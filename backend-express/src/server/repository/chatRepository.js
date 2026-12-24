const crypto = require('crypto');
const pool = require('../../config/db');

function buildDirectKey(userA, userB) {
  return [String(userA), String(userB)].sort().join(':');
}

async function getUserChatAccess(userId) {
  const { rows } = await pool.query(
    `SELECT id, name, email, stock_point_id, can_chats, can_create_group
     FROM users
     WHERE id = $1 AND COALESCE(is_deleted, false) = false`,
    [userId]
  );
  return rows[0] || null;
}

async function assertCanChat(userId) {
  const user = await getUserChatAccess(userId);
  if (!user || !user.can_chats) {
    throw new Error('CHAT_NOT_ALLOWED');
  }
  return user;
}

async function assertCanCreateGroup(userId) {
  const user = await assertCanChat(userId);
  if (!user.can_create_group) {
    throw new Error('GROUP_CREATE_NOT_ALLOWED');
  }
  return user;
}

async function listChatUsers(actorUserId, search = '') {
  await assertCanChat(actorUserId);

  const params = [actorUserId];
  let searchSql = '';

  const q = String(search || '').trim();
  if (q) {
    params.push(`%${q}%`);
    searchSql = `
      AND (
        u.name ILIKE $2
        OR u.email ILIKE $2
        OR COALESCE(sp.kode_spoint, '') ILIKE $2
        OR COALESCE(sp.nama_spoint, '') ILIKE $2
      )
    `;
  }

  const { rows } = await pool.query(
    `SELECT
       u.id,
       u.name,
       u.email,
       u.stock_point_id,
       u.can_chats,
       u.can_create_group,
       sp.kode_spoint,
       sp.nama_spoint,
       sp.nama_cab
     FROM users u
     LEFT JOIN stock_points sp ON sp.id = u.stock_point_id
     WHERE COALESCE(u.is_deleted, false) = false
       AND u.can_chats = true
       AND u.id <> $1
       ${searchSql}
     ORDER BY u.name ASC`,
    params
  );

  return rows;
}

async function isRoomMember(roomId, userId) {
  const { rows } = await pool.query(
    `SELECT 1 FROM chat_room_members WHERE room_id = $1 AND user_id = $2`,
    [roomId, userId]
  );
  return rows.length > 0;
}

async function getRoomMemberIds(roomId) {
  const { rows } = await pool.query(
    `SELECT user_id FROM chat_room_members WHERE room_id = $1`,
    [roomId]
  );
  return rows.map((r) => r.user_id);
}

async function resolveMentionTargets(client, roomId, senderId, rawMentions = [], mentionAll = false, body = '') {
  const { rows: members } = await client.query(
    `SELECT crm.user_id, u.name
     FROM chat_room_members crm
     JOIN users u ON u.id = crm.user_id
     WHERE crm.room_id = $1
       AND COALESCE(u.is_deleted, false) = false`,
    [roomId]
  );

  const memberMap = new Map(members.map((m) => [String(m.user_id), m.name]));
  const isAll = Boolean(mentionAll) || /(^|\s)@(all|everyone)\b/i.test(String(body || ''));

  let targetIds = [];
  if (isAll) {
    targetIds = members
      .map((m) => String(m.user_id))
      .filter((uid) => uid !== String(senderId));
  } else {
    const cleanIds = Array.from(
      new Set(
        (Array.isArray(rawMentions) ? rawMentions : [])
          .map((x) => String(x?.user_id ?? x ?? '').trim())
          .filter(Boolean)
      )
    );
    targetIds = cleanIds.filter((uid) => memberMap.has(uid) && uid !== String(senderId));
  }

  const mentionsJson = targetIds.map((uid) => ({
    user_id: uid,
    name: memberMap.get(uid) || null
  }));

  return { isAll, targetIds, mentionsJson };
}

async function getOrCreateDirectRoom(actorUserId, targetUserId) {
  await assertCanChat(actorUserId);
  const target = await getUserChatAccess(targetUserId);
  if (!target || !target.can_chats) {
    throw new Error('TARGET_CHAT_NOT_ALLOWED');
  }

  if (String(actorUserId) === String(targetUserId)) {
    throw new Error('CANNOT_CHAT_SELF');
  }

  const directKey = buildDirectKey(actorUserId, targetUserId);
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const existing = await client.query(
      `SELECT id, room_type, direct_key, name, created_by, last_message_id, last_message_at, created_at
       FROM chat_rooms
       WHERE direct_key = $1`,
      [directKey]
    );

    if (existing.rows.length) {
      await client.query('COMMIT');
      return { room: existing.rows[0], created: false };
    }

    const roomId = crypto.randomUUID();
    const { rows } = await client.query(
      `INSERT INTO chat_rooms (id, room_type, direct_key, name, created_by)
       VALUES ($1, 'DIRECT', $2, NULL, $3)
       ON CONFLICT (direct_key) DO UPDATE SET direct_key = EXCLUDED.direct_key
       RETURNING id, room_type, direct_key, name, created_by, last_message_id, last_message_at, created_at`,
      [roomId, directKey, actorUserId]
    );

    const room = rows[0];

    await client.query(
      `INSERT INTO chat_room_members (room_id, user_id, role)
       VALUES ($1, $2, 'MEMBER'), ($1, $3, 'MEMBER')
       ON CONFLICT (room_id, user_id) DO NOTHING`,
      [room.id, actorUserId, targetUserId]
    );

    await client.query('COMMIT');
    return { room, created: true };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function createGroupRoom(actorUserId, name, memberIds = []) {
  await assertCanCreateGroup(actorUserId);

  const uniqueMembers = Array.from(
    new Set([String(actorUserId), ...memberIds.map((id) => String(id)).filter(Boolean)])
  );

  if (uniqueMembers.length < 2) {
    throw new Error('GROUP_MIN_MEMBERS');
  }

  const { rows: validMembers } = await pool.query(
    `SELECT id FROM users
     WHERE id = ANY($1::uuid[])
       AND COALESCE(is_deleted, false) = false
       AND can_chats = true`,
    [uniqueMembers]
  );
  const validSet = new Set(validMembers.map((r) => String(r.id)));
  const filteredMembers = uniqueMembers.filter((id) => validSet.has(id));

  if (!filteredMembers.includes(String(actorUserId)) || filteredMembers.length < 2) {
    throw new Error('GROUP_INVALID_MEMBERS');
  }

  const roomId = crypto.randomUUID();
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const { rows } = await client.query(
      `INSERT INTO chat_rooms (id, room_type, direct_key, name, created_by)
       VALUES ($1, 'GROUP', NULL, $2, $3)
       RETURNING id, room_type, direct_key, name, created_by, last_message_id, last_message_at, created_at`,
      [roomId, name.trim(), actorUserId]
    );

    const room = rows[0];

    const values = [];
    const placeholders = [];
    filteredMembers.forEach((uid, idx) => {
      const base = idx * 3;
      const role = uid === String(actorUserId) ? 'ADMIN' : 'MEMBER';
      values.push(room.id, uid, role);
      placeholders.push(`($${base + 1}, $${base + 2}, $${base + 3})`);
    });

    await client.query(
      `INSERT INTO chat_room_members (room_id, user_id, role)
       VALUES ${placeholders.join(',')}
       ON CONFLICT (room_id, user_id) DO NOTHING`,
      values
    );

    await client.query('COMMIT');
    return room;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function listUserRooms(userId) {
  await assertCanChat(userId);

  const { rows } = await pool.query(
    `
    SELECT
      r.id,
      r.room_type,
      r.name,
      r.created_by,
      r.last_message_id,
      r.last_message_at,
      r.created_at,
      m.role AS my_role,
      m.last_read_at,
      lm.body AS last_message_body,
      lm.message_type AS last_message_type,
      lm.attachment_name AS last_message_attachment_name,
      lm.sender_id AS last_message_sender_id,
      COALESCE((
        SELECT COUNT(*)::int
        FROM chat_messages msg
        WHERE msg.room_id = r.id
          AND msg.sender_id <> $1
          AND (m.last_read_at IS NULL OR msg.created_at > m.last_read_at)
      ), 0) AS unread_count,
      COALESCE((
        SELECT COUNT(*)::int
        FROM chat_message_mentions cmm
        JOIN chat_messages msg ON msg.id = cmm.message_id
        WHERE cmm.room_id = r.id
          AND cmm.mentioned_user_id = $1
          AND msg.sender_id <> $1
          AND (m.last_read_at IS NULL OR msg.created_at > m.last_read_at)
      ), 0) AS unread_mention_count,
      COALESCE((
        SELECT array_agg(cmm.message_id ORDER BY msg.created_at ASC, msg.id ASC)
        FROM chat_message_mentions cmm
        JOIN chat_messages msg ON msg.id = cmm.message_id
        WHERE cmm.room_id = r.id
          AND cmm.mentioned_user_id = $1
          AND msg.sender_id <> $1
          AND (m.last_read_at IS NULL OR msg.created_at > m.last_read_at)
      ), ARRAY[]::uuid[]) AS unread_mention_ids,
      (
        SELECT cmm.message_id
        FROM chat_message_mentions cmm
        JOIN chat_messages msg ON msg.id = cmm.message_id
        WHERE cmm.room_id = r.id
          AND cmm.mentioned_user_id = $1
          AND msg.sender_id <> $1
          AND (m.last_read_at IS NULL OR msg.created_at > m.last_read_at)
        ORDER BY msg.created_at ASC, msg.id ASC
        LIMIT 1
      ) AS first_unread_mention_id,
      COALESCE((
        SELECT json_agg(
          json_build_object(
            'user_id', u.id,
            'name', u.name,
            'email', u.email,
            'stock_point_id', u.stock_point_id,
            'role', crm.role,
            'last_read_at', crm.last_read_at
          )
        )
        FROM chat_room_members crm
        JOIN users u ON u.id = crm.user_id
        WHERE crm.room_id = r.id
          AND COALESCE(u.is_deleted, false) = false
      ), '[]'::json) AS members
    FROM chat_room_members m
    JOIN chat_rooms r ON r.id = m.room_id
    LEFT JOIN chat_messages lm ON lm.id = r.last_message_id
    WHERE m.user_id = $1
    ORDER BY r.last_message_at DESC NULLS LAST, r.created_at DESC
    `,
    [userId]
  );

  return rows;
}

async function getRoomMessages(roomId, userId, { before, limit = 40 } = {}) {
  await assertCanChat(userId);

  const allowed = await isRoomMember(roomId, userId);
  if (!allowed) {
    throw new Error('FORBIDDEN_ROOM');
  }

  const safeLimit = Math.min(Math.max(Number(limit) || 40, 1), 100);
  const params = [roomId, userId];
  let cursorSql = '';

  if (before) {
    params.push(before);
    cursorSql = `AND msg.created_at < $${params.length}`;
  }

  params.push(safeLimit);

  const { rows } = await pool.query(
    `
    SELECT
      msg.id,
      msg.room_id,
      msg.sender_id,
      u.name AS sender_name,
      u.email AS sender_email,
      msg.body,
      msg.message_type,
      msg.attachment_url,
      msg.attachment_name,
      msg.attachment_mime,
      msg.attachment_size,
      msg.mention_all,
      COALESCE(msg.mentions, '[]'::jsonb) AS mentions,
      (
        msg.sender_id <> $2 AND (
          msg.mention_all = true
          OR EXISTS (
            SELECT 1 FROM chat_message_mentions cmm
            WHERE cmm.message_id = msg.id AND cmm.mentioned_user_id = $2
          )
        )
      ) AS is_mentioned_me,
      msg.created_at
    FROM chat_messages msg
    LEFT JOIN users u ON u.id = msg.sender_id
    WHERE msg.room_id = $1
      ${cursorSql}
    ORDER BY msg.created_at DESC, msg.id DESC
    LIMIT $${params.length}
    `,
    params
  );

  return rows.reverse();
}

async function getRoomMessagesAround(roomId, userId, aroundMessageId, { limit = 40 } = {}) {
  await assertCanChat(userId);

  const allowed = await isRoomMember(roomId, userId);
  if (!allowed) {
    throw new Error('FORBIDDEN_ROOM');
  }

  const safeLimit = Math.min(Math.max(Number(limit) || 40, 10), 100);
  const half = Math.floor(safeLimit / 2);

  const { rows: anchorRows } = await pool.query(
    `SELECT id, created_at
     FROM chat_messages
     WHERE id = $1 AND room_id = $2`,
    [aroundMessageId, roomId]
  );

  if (!anchorRows.length) {
    return getRoomMessages(roomId, userId, { limit: safeLimit });
  }

  const anchor = anchorRows[0];

  const selectCols = `
    SELECT
      msg.id,
      msg.room_id,
      msg.sender_id,
      u.name AS sender_name,
      u.email AS sender_email,
      msg.body,
      msg.message_type,
      msg.attachment_url,
      msg.attachment_name,
      msg.attachment_mime,
      msg.attachment_size,
      msg.mention_all,
      COALESCE(msg.mentions, '[]'::jsonb) AS mentions,
      (
        msg.sender_id <> $2 AND (
          msg.mention_all = true
          OR EXISTS (
            SELECT 1 FROM chat_message_mentions cmm
            WHERE cmm.message_id = msg.id AND cmm.mentioned_user_id = $2
          )
        )
      ) AS is_mentioned_me,
      msg.created_at
    FROM chat_messages msg
    LEFT JOIN users u ON u.id = msg.sender_id
  `;

  const olderRes = await pool.query(
    `
    ${selectCols}
    WHERE msg.room_id = $1
      AND (msg.created_at < $3 OR (msg.created_at = $3 AND msg.id < $4))
    ORDER BY msg.created_at DESC, msg.id DESC
    LIMIT $5
    `,
    [roomId, userId, anchor.created_at, anchor.id, half]
  );

  const anchorAndNewerRes = await pool.query(
    `
    ${selectCols}
    WHERE msg.room_id = $1
      AND (msg.created_at > $3 OR (msg.created_at = $3 AND msg.id >= $4))
    ORDER BY msg.created_at ASC, msg.id ASC
    LIMIT $5
    `,
    [roomId, userId, anchor.created_at, anchor.id, safeLimit - olderRes.rows.length]
  );

  const older = olderRes.rows.reverse();
  const newer = anchorAndNewerRes.rows;

  const mapById = new Map();
  for (const row of [...older, ...newer]) {
    mapById.set(String(row.id), row);
  }
  return Array.from(mapById.values());
}

async function getUnreadMentionIds(roomId, userId) {
  await assertCanChat(userId);
  const allowed = await isRoomMember(roomId, userId);
  if (!allowed) throw new Error('FORBIDDEN_ROOM');

  const { rows } = await pool.query(
    `
    SELECT cmm.message_id
    FROM chat_message_mentions cmm
    JOIN chat_messages msg ON msg.id = cmm.message_id
    JOIN chat_room_members m ON m.room_id = cmm.room_id AND m.user_id = $2
    WHERE cmm.room_id = $1
      AND cmm.mentioned_user_id = $2
      AND msg.sender_id <> $2
      AND (m.last_read_at IS NULL OR msg.created_at > m.last_read_at)
    ORDER BY msg.created_at ASC, msg.id ASC
    `,
    [roomId, userId]
  );

  return rows.map((r) => String(r.message_id));
}

async function createMessage(roomId, senderId, payload = {}) {
  await assertCanChat(senderId);

  const input = typeof payload === 'string' ? { body: payload } : (payload || {});
  const cleanBody = String(input.body || '').trim();
  const attachment = input.attachment || null;
  const mentionAllInput = Boolean(input.mention_all ?? input.mentionAll ?? false);
  const mentionsInput = input.mentions ?? input.mentioned_user_ids ?? [];

  const hasAttachment = Boolean(attachment && attachment.attachment_url);
  if (!cleanBody && !hasAttachment) {
    throw new Error('EMPTY_MESSAGE');
  }

  const messageType = hasAttachment ? 'image' : 'text';
  const attachmentUrl = hasAttachment ? String(attachment.attachment_url) : null;
  const attachmentName = hasAttachment ? (attachment.attachment_name || 'screenshot.png') : null;
  const attachmentMime = hasAttachment ? (attachment.attachment_mime || 'image/png') : null;
  const attachmentSize =
    hasAttachment && Number.isFinite(Number(attachment.attachment_size))
      ? Number(attachment.attachment_size)
      : null;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const memberRes = await client.query(
      `SELECT 1 FROM chat_room_members WHERE room_id = $1 AND user_id = $2`,
      [roomId, senderId]
    );
    if (!memberRes.rows.length) {
      throw new Error('FORBIDDEN_ROOM');
    }

    const { isAll, targetIds, mentionsJson } = await resolveMentionTargets(
      client,
      roomId,
      senderId,
      mentionsInput,
      mentionAllInput,
      cleanBody
    );

    const messageId = crypto.randomUUID();
    const { rows: msgRows } = await client.query(
      `INSERT INTO chat_messages (
         id, room_id, sender_id, body,
         message_type, attachment_url, attachment_name, attachment_mime, attachment_size,
         mention_all, mentions
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb)
       RETURNING
         id, room_id, sender_id, body,
         message_type, attachment_url, attachment_name, attachment_mime, attachment_size,
         mention_all, mentions, created_at`,
      [
        messageId,
        roomId,
        senderId,
        cleanBody || null,
        messageType,
        attachmentUrl,
        attachmentName,
        attachmentMime,
        attachmentSize,
        isAll,
        JSON.stringify(mentionsJson)
      ]
    );

    for (const targetUserId of targetIds) {
      await client.query(
        `INSERT INTO chat_message_mentions (
           id, room_id, message_id, mentioned_user_id, is_mention_all, created_at
         )
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (message_id, mentioned_user_id) DO NOTHING`,
        [crypto.randomUUID(), roomId, messageId, targetUserId, isAll, msgRows[0].created_at]
      );
    }

    await client.query(
      `UPDATE chat_rooms
       SET last_message_id = $1, last_message_at = $2
       WHERE id = $3`,
      [messageId, msgRows[0].created_at, roomId]
    );

    await client.query(
      `UPDATE chat_room_members
       SET last_read_at = GREATEST(COALESCE(last_read_at, $1), $1)
       WHERE room_id = $2 AND user_id = $3`,
      [msgRows[0].created_at, roomId, senderId]
    );

    const { rows: senderRows } = await client.query(
      `SELECT name, email FROM users WHERE id = $1`,
      [senderId]
    );

    await client.query('COMMIT');

    return {
      ...msgRows[0],
      sender_name: senderRows[0]?.name || null,
      sender_email: senderRows[0]?.email || null,
      mentioned_user_ids: targetIds
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function markRoomRead(roomId, userId) {
  await assertCanChat(userId);

  const allowed = await isRoomMember(roomId, userId);
  if (!allowed) {
    throw new Error('FORBIDDEN_ROOM');
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const { rows } = await client.query(
      `UPDATE chat_room_members
       SET last_read_at = GREATEST(
         COALESCE(last_read_at, 'epoch'::timestamptz),
         COALESCE(
           (SELECT MAX(created_at) FROM chat_messages WHERE room_id = $1),
           NOW()
         )
       )
       WHERE room_id = $1 AND user_id = $2
       RETURNING room_id, user_id, last_read_at`,
      [roomId, userId]
    );

    await client.query('SAVEPOINT sp_mention_read');
    try {
      await client.query(
        `UPDATE chat_message_mentions
         SET read_at = COALESCE(read_at, NOW())
         WHERE room_id = $1 AND mentioned_user_id = $2 AND read_at IS NULL`,
        [roomId, userId]
      );
      await client.query('RELEASE SAVEPOINT sp_mention_read');
    } catch {
      await client.query('ROLLBACK TO SAVEPOINT sp_mention_read');
    }

    await client.query('COMMIT');
    return rows[0];
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function markMentionRead(roomId, userId, messageId) {
  await assertCanChat(userId);

  const allowed = await isRoomMember(roomId, userId);
  if (!allowed) {
    throw new Error('FORBIDDEN_ROOM');
  }

  const { rows: msgRows } = await pool.query(
    `SELECT created_at FROM chat_messages WHERE id = $1 AND room_id = $2`,
    [messageId, roomId]
  );
  if (!msgRows.length) {
    throw new Error('MESSAGE_NOT_FOUND');
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    await client.query('SAVEPOINT sp_single_mention_read');
    try {
      await client.query(
        `UPDATE chat_message_mentions
         SET read_at = COALESCE(read_at, NOW())
         WHERE room_id = $1 AND message_id = $2 AND mentioned_user_id = $3 AND read_at IS NULL`,
        [roomId, messageId, userId]
      );
      await client.query('RELEASE SAVEPOINT sp_single_mention_read');
    } catch {
      await client.query('ROLLBACK TO SAVEPOINT sp_single_mention_read');
    }

    const { rows: memberRows } = await client.query(
      `UPDATE chat_room_members
       SET last_read_at = GREATEST(COALESCE(last_read_at, $3), $3)
       WHERE room_id = $1 AND user_id = $2
       RETURNING room_id, user_id, last_read_at`,
      [roomId, userId, msgRows[0].created_at]
    );

    const remainingIds = await getUnreadMentionIds(roomId, userId);
    await client.query('COMMIT');

    return {
      receipt: memberRows[0],
      unread_mention_ids: remainingIds,
      unread_mention_count: remainingIds.length,
      first_unread_mention_id: remainingIds[0] || null
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function addGroupMembers(roomId, actorUserId, memberIds = [], { addAll = false } = {}) {
  await assertCanCreateGroup(actorUserId);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const roomRes = await client.query(
      `SELECT id, room_type FROM chat_rooms WHERE id = $1`,
      [roomId]
    );
    if (!roomRes.rows.length) throw new Error('ROOM_NOT_FOUND');
    if (roomRes.rows[0].room_type !== 'GROUP') throw new Error('NOT_A_GROUP');

    const roleRes = await client.query(
      `SELECT role FROM chat_room_members WHERE room_id = $1 AND user_id = $2`,
      [roomId, actorUserId]
    );
    if (!roleRes.rows.length || roleRes.rows[0].role !== 'ADMIN') {
      throw new Error('FORBIDDEN_ADMIN');
    }

    let targetIds = [];
    if (addAll) {
      const { rows: allUsers } = await client.query(
        `SELECT id FROM users
         WHERE COALESCE(is_deleted, false) = false
           AND can_chats = true
           AND id <> $1`,
        [actorUserId]
      );
      targetIds = allUsers.map((r) => String(r.id));
    } else {
      const uniqueIds = Array.from(new Set(memberIds.map((id) => String(id)).filter(Boolean)));
      if (uniqueIds.length) {
        const { rows: validUsers } = await client.query(
          `SELECT id FROM users
           WHERE id = ANY($1::uuid[])
             AND COALESCE(is_deleted, false) = false
             AND can_chats = true`,
          [uniqueIds]
        );
        targetIds = validUsers.map((r) => String(r.id));
      }
    }

    for (const uid of targetIds) {
      await client.query(
        `INSERT INTO chat_room_members (room_id, user_id, role)
         VALUES ($1, $2, 'MEMBER')
         ON CONFLICT (room_id, user_id) DO NOTHING`,
        [roomId, uid]
      );
    }

    await client.query('COMMIT');
    return await getRoomMemberIds(roomId);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function removeGroupMember(roomId, actorUserId, targetUserId) {
  await assertCanCreateGroup(actorUserId);

  const targetId = String(targetUserId || '').trim();
  if (!targetId) throw new Error('INVALID_MEMBER');
  if (String(actorUserId) === targetId) throw new Error('CANNOT_KICK_SELF');

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const roomRes = await client.query(
      `SELECT id, room_type FROM chat_rooms WHERE id = $1`,
      [roomId]
    );
    if (!roomRes.rows.length) throw new Error('ROOM_NOT_FOUND');
    if (roomRes.rows[0].room_type !== 'GROUP') throw new Error('NOT_A_GROUP');

    const roleRes = await client.query(
      `SELECT role FROM chat_room_members WHERE room_id = $1 AND user_id = $2`,
      [roomId, actorUserId]
    );
    if (!roleRes.rows.length || roleRes.rows[0].role !== 'ADMIN') {
      throw new Error('FORBIDDEN_ADMIN');
    }

    const memberRes = await client.query(
      `SELECT user_id, role FROM chat_room_members WHERE room_id = $1 AND user_id = $2`,
      [roomId, targetId]
    );
    if (!memberRes.rows.length) throw new Error('MEMBER_NOT_FOUND');

    const remainingMembers = await getRoomMemberIds(roomId);

    await client.query(
      `DELETE FROM chat_room_members WHERE room_id = $1 AND user_id = $2`,
      [roomId, targetId]
    );

    await client.query('COMMIT');
    return {
      kicked_user_id: targetId,
      remaining_member_ids: remainingMembers.filter((id) => String(id) !== targetId)
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

module.exports = {
  buildDirectKey,
  getUserChatAccess,
  listChatUsers,
  isRoomMember,
  getRoomMemberIds,
  getOrCreateDirectRoom,
  createGroupRoom,
  listUserRooms,
  getRoomMessages,
  createMessage,
  markRoomRead,
  markMentionRead,
  addGroupMembers,
  removeGroupMember,
  getRoomMessagesAround,
  getUnreadMentionIds
};