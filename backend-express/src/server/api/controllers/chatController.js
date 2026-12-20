const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const multer = require('multer');
const chatRepo = require('../../repository/chatRepository');

const UPLOAD_ROOT = path.resolve(process.cwd(), 'uploads', 'chat');
const ALLOWED_IMAGE_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif'
]);

const uploadStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const roomId = String(req.params?.roomId || req.body?.room_id || 'general').replace(/[^a-zA-Z0-9_-]/g, '');
    const dest = path.join(UPLOAD_ROOT, roomId);
    fs.mkdirSync(dest, { recursive: true });
    cb(null, dest);
  },
  filename: (req, file, cb) => {
    const extMap = {
      'image/png': '.png',
      'image/jpeg': '.jpg',
      'image/webp': '.webp',
      'image/gif': '.gif'
    };
    const ext = extMap[file.mimetype] || path.extname(file.originalname || '').toLowerCase() || '.png';
    cb(null, `${crypto.randomUUID()}${ext}`);
  }
});

exports.uploadAttachmentMiddleware = multer({
  storage: uploadStorage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!ALLOWED_IMAGE_MIME.has(file.mimetype)) {
      return cb(new Error('INVALID_ATTACHMENT'));
    }
    cb(null, true);
  }
}).single('file');

function getPresence(req) {
  return req.app.get('chatPresence') || null;
}

function handleError(res, err) {
  const code = err?.message;
  const map = {
    CANNOT_CHAT_SELF: [400, 'Tidak bisa membuat chat pribadi dengan akun sendiri'],
    GROUP_MIN_MEMBERS: [400, 'Grup minimal harus memiliki 2 anggota termasuk pembuat'],
    EMPTY_MESSAGE: [400, 'Pesan atau lampiran gambar tidak boleh kosong'],
    INVALID_ATTACHMENT: [400, 'Hanya file gambar (PNG, JPG, WEBP, GIF) maks. 5 MB yang diizinkan'],
    ROOM_NOT_FOUND: [404, 'Room chat tidak ditemukan'],
    NOT_A_GROUP: [400, 'Aksi ini hanya berlaku untuk room grup'],
    FORBIDDEN_ROOM: [403, 'Anda bukan anggota room chat ini'],
    FORBIDDEN_ADMIN: [403, 'Hanya ADMIN grup yang boleh menambah anggota'],
    CHAT_NOT_ALLOWED: [403, 'Akun Anda belum diizinkan menggunakan fitur chat'],
    TARGET_CHAT_NOT_ALLOWED: [400, 'User tujuan belum diizinkan menggunakan fitur chat'],
    GROUP_CREATE_NOT_ALLOWED: [403, 'Akun Anda tidak memiliki izin membuat grup chat'],
    GROUP_INVALID_MEMBERS: [400, 'Anggota grup tidak valid atau belum diizinkan chat'],
  };

  if (map[code]) {
    const [status, message] = map[code];
    return res.status(status).json({ success: false, message });
  }
  return res.status(500).json({ success: false, message: err?.message || 'Terjadi kesalahan server' });
}

function emitToUsers(io, userIds, eventName, payload) {
  if (!io) return;
  const uniqueIds = Array.from(new Set((userIds || []).map((id) => String(id)).filter(Boolean)));
  uniqueIds.forEach((uid) => {
    io.to(`user:${uid}`).emit(eventName, payload);
  });
}

exports.getOnlineUsers = (req, res) => {
  const presence = getPresence(req);
  const onlineUserIds = presence ? presence.getOnlineUserIds() : [];
  return res.json({ success: true, data: onlineUserIds });
};

exports.listUsers = async (req, res) => {
  try {
    const userId = String(req.user.id);
    const search = String(req.query?.q || '');
    const presence = getPresence(req);
    const users = await chatRepo.listChatUsers(userId, search);

    const enriched = users.map((u) => ({
      ...u,
      online: presence ? presence.isUserOnline(u.id) : false
    }));

    return res.json({ success: true, data: enriched });
  } catch (err) {
    return handleError(res, err);
  }
};

exports.listRooms = async (req, res) => {
  try {
    const userId = String(req.user.id);
    const presence = getPresence(req);
    const rooms = await chatRepo.listUserRooms(userId);

    const enriched = rooms.map((room) => ({
      ...room,
      members: (room.members || []).map((m) => ({
        ...m,
        online: presence ? presence.isUserOnline(m.user_id) : false
      }))
    }));

    return res.json({ success: true, data: enriched });
  } catch (err) {
    return handleError(res, err);
  }
};

exports.createDirectRoom = async (req, res) => {
  try {
    const userId = String(req.user.id);
    const targetUserId = req.body?.target_user_id ? String(req.body.target_user_id) : '';
    if (!targetUserId) {
      return res.status(400).json({ success: false, message: 'target_user_id wajib diisi' });
    }

    const result = await chatRepo.getOrCreateDirectRoom(userId, targetUserId);
    const io = req.app.get('io');
    if (result.created) {
      emitToUsers(io, [userId, targetUserId], 'room:created', result.room);
    }

    return res.status(result.created ? 201 : 200).json({
      success: true,
      data: result.room,
      created: result.created
    });
  } catch (err) {
    return handleError(res, err);
  }
};

exports.createGroupRoom = async (req, res) => {
  try {
    const userId = String(req.user.id);
    const { name, member_ids: memberIds } = req.body || {};
    if (!name || !String(name).trim()) {
      return res.status(400).json({ success: false, message: 'Nama grup wajib diisi' });
    }
    if (!Array.isArray(memberIds)) {
      return res.status(400).json({ success: false, message: 'member_ids harus berupa array' });
    }

    const room = await chatRepo.createGroupRoom(userId, name, memberIds);
    const memberUserIds = await chatRepo.getRoomMemberIds(room.id);
    emitToUsers(req.app.get('io'), memberUserIds, 'room:created', room);

    return res.status(201).json({ success: true, data: room });
  } catch (err) {
    return handleError(res, err);
  }
};

exports.addGroupMembers = async (req, res) => {
  try {
    const userId = String(req.user.id);
    const { roomId } = req.params;
    const { member_ids: memberIds } = req.body || {};
    if (!Array.isArray(memberIds) || !memberIds.length) {
      return res.status(400).json({ success: false, message: 'member_ids wajib diisi' });
    }

    const allMembers = await chatRepo.addGroupMembers(roomId, userId, memberIds);
    emitToUsers(req.app.get('io'), allMembers, 'room:members_updated', {
      room_id: roomId,
      member_ids: allMembers
    });

    return res.json({ success: true, data: { room_id: roomId, member_ids: allMembers } });
  } catch (err) {
    return handleError(res, err);
  }
};

exports.getMessages = async (req, res) => {
  try {
    const userId = String(req.user.id);
    const { roomId } = req.params;
    const { before, limit } = req.query;

    const messages = await chatRepo.getRoomMessages(roomId, userId, { before, limit });
    return res.json({ success: true, data: messages });
  } catch (err) {
    return handleError(res, err);
  }
};

exports.uploadAttachment = async (req, res) => {
  try {
    const userId = String(req.user.id);
    const { roomId } = req.params;
    await chatRepo.getUserChatAccess(userId);
    const allowed = await chatRepo.isRoomMember(roomId, userId);
    if (!allowed) {
      return res.status(403).json({ success: false, message: 'Anda bukan anggota room chat ini' });
    }
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'File gambar wajib diunggah' });
    }

    const safeRoom = String(roomId).replace(/[^a-zA-Z0-9_-]/g, '');
    return res.status(201).json({
      success: true,
      data: {
        attachment_url: `/uploads/chat/${safeRoom}/${req.file.filename}`,
        attachment_name: req.file.originalname || req.file.filename,
        attachment_mime: req.file.mimetype,
        attachment_size: req.file.size
      }
    });
  } catch (err) {
    return handleError(res, err);
  }
};

exports.sendMessage = async (req, res) => {
  try {
    const userId = String(req.user.id);
    const { roomId } = req.params;
    const { body, attachment_url, attachment_name, attachment_mime, attachment_size } = req.body || {};

    let attachment = null;
    if (req.file) {
      const safeRoom = String(roomId).replace(/[^a-zA-Z0-9_-]/g, '');
      attachment = {
        attachment_url: `/uploads/chat/${safeRoom}/${req.file.filename}`,
        attachment_name: req.file.originalname || req.file.filename,
        attachment_mime: req.file.mimetype,
        attachment_size: req.file.size
      };
    } else if (attachment_url) {
      attachment = {
        attachment_url,
        attachment_name,
        attachment_mime,
        attachment_size
      };
    }

    const message = await chatRepo.createMessage(roomId, userId, { body, attachment });
    const memberIds = await chatRepo.getRoomMemberIds(roomId);
    emitToUsers(req.app.get('io'), memberIds, 'message:new', message);

    return res.status(201).json({ success: true, data: message });
  } catch (err) {
    return handleError(res, err);
  }
};

exports.markRead = async (req, res) => {
  try {
    const userId = String(req.user.id);
    const { roomId } = req.params;

    const receipt = await chatRepo.markRoomRead(roomId, userId);
    const memberIds = await chatRepo.getRoomMemberIds(roomId);
    emitToUsers(req.app.get('io'), memberIds, 'room:read', receipt);

    return res.json({ success: true, data: receipt });
  } catch (err) {
    return handleError(res, err);
  }
};

exports.getMyAccess = async (req, res) => {
  try {
    const access = await chatRepo.getUserChatAccess(String(req.user.id));
    return res.json({
      success: true,
      data: {
        can_chats: Boolean(access?.can_chats),
        can_create_group: Boolean(access?.can_create_group)
      }
    });
  } catch (err) {
    return handleError(res, err);
  }
};