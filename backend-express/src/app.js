require("dotenv").config();
const express = require("express");
const cors = require("cors");
const path = require("path");
const http = require("http");
const jwt = require("jsonwebtoken");
const { Server } = require("socket.io");

const app = express();

// Buat HTTP Server dari aplikasi Express
const server = http.createServer(app);

// Inisialisasi Socket.io dengan CORS yang disamakan dengan Express
const io = new Server(server, {
  cors: {
    origin: process.env.CORS_ORIGIN || "*"
  }
});

const formRoutes = require("./routes/formRoutes");
const ocrRoute = require("./routes/ocr");
const authRoute = require("./routes/auth");
const userRoutes = require("./routes/userRoutes");
const menuRoutes = require("./routes/menuRoutes");
const workspaceRoutes = require("./routes/workspaceRoutes");
const stockpointRoutes = require("./routes/stockpointRoutes");
const spreadsheetRoutes = require("./routes/spreadsheetRoutes.js");
const monitorRouter = require("./routes/monitorRoutes.js");
const digitalReceiptRoutes = require("./routes/receiptRoutes.js");
const chatRoutes = require("./routes/chatRoutes.js");
const chatRepo = require("./server/repository/chatRepository.js");

app.set("trust proxy", true);

app.use(express.json());

app.use(
  cors({
    origin: process.env.CORS_ORIGIN || "*"
  })
);

// =========================================================================
// STATIC FILES (Dua lokasi terpisah agar OCR & Form tidak saling ganggu)
// =========================================================================
app.use("/uploads", express.static(path.join(__dirname, "..", "public", "uploads")));
app.use("/uploads", express.static(path.join(__dirname, "..", "uploads")));

// =========================================================================
// PRESENCE ONLINE (IN-MEMORY, TANPA TABEL DB)
// =========================================================================
const onlineSockets = new Map(); // userId -> Set<socketId>

const chatPresence = {
  addSocket(userId, socketId) {
    const key = String(userId);
    const set = onlineSockets.get(key) || new Set();
    const wasOffline = set.size === 0;
    set.add(socketId);
    onlineSockets.set(key, set);
    return wasOffline;
  },
  removeSocket(userId, socketId) {
    const key = String(userId);
    const set = onlineSockets.get(key);
    if (!set) return false;
    set.delete(socketId);
    if (set.size === 0) {
      onlineSockets.delete(key);
      return true;
    }
    return false;
  },
  isUserOnline(userId) {
    return (onlineSockets.get(String(userId))?.size || 0) > 0;
  },
  getOnlineUserIds() {
    return Array.from(onlineSockets.keys());
  }
};

app.set("io", io);
app.set("chatPresence", chatPresence);

// =========================================================================
app.use("/api/ocr", ocrRoute);
app.use("/api/auth", authRoute);
app.use("/api/forms", formRoutes);
app.use("/api/users", userRoutes);
app.use("/api/menus", menuRoutes);
app.use("/api/workspace", workspaceRoutes);
app.use("/api/stock-points", stockpointRoutes);
app.use("/api/spreadsheets", spreadsheetRoutes);
app.use("/api/monitor", monitorRouter);
app.use("/api/receipts", digitalReceiptRoutes);
app.use("/api/chat", chatRoutes);

app.get("/", (req, res) => {
  res.send("Express Server Running 🚀");
});

// =========================================================================
// AUTH OPSIONAL UNTUK SOCKET.IO (SPREADSHEET TETAP JALAN MESKI TANPA TOKEN)
// =========================================================================
io.use((socket, next) => {
  const rawToken =
    socket.handshake.auth?.token ||
    socket.handshake.headers?.authorization?.replace(/^Bearer\s+/i, "");

  if (!rawToken) {
    socket.data.userId = null;
    return next();
  }

  try {
    const secret = process.env.JWT_SECRET || process.env.ACCESS_TOKEN_SECRET;
    if (!secret) {
      socket.data.userId = null;
      return next();
    }
    const decoded = jwt.verify(rawToken, secret);
    const uid = decoded?.id ?? decoded?.userId ?? decoded?.user_id ?? decoded?.sub ?? null;
    socket.data.userId = uid ? String(uid) : null;
  } catch {
    socket.data.userId = null;
  }

  return next();
});

// =========================================================================
// LOGIKA SOCKET.IO (SPREADSHEET + CHAT & STATUS ONLINE)
// =========================================================================
const activeRowLocks = {};

io.on("connection", (socket) => {
  console.log("Client terhubung via WebSocket:", socket.id);

  const registerUserSocket = (rawUserId) => {
    const userId = rawUserId ? String(rawUserId) : null;
    if (!userId) return;
    if (socket.data.userId === userId && socket.rooms.has(`user:${userId}`)) return;

    socket.data.userId = userId;
    socket.join(`user:${userId}`);
    const becameOnline = chatPresence.addSocket(userId, socket.id);
    if (becameOnline) {
      io.emit("user:status", { user_id: userId, online: true });
    }
  };

  if (socket.data.userId) {
    registerUserSocket(socket.data.userId);
  }

  socket.on("auth:identify", (payload) => {
    const uid = typeof payload === "string" ? payload : payload?.user_id || payload?.userId;
    registerUserSocket(uid);
    socket.emit("presence:snapshot", chatPresence.getOnlineUserIds());
  });

  // --- CHAT EVENTS ---
  socket.on("chat:join_rooms", async () => {
    const userId = socket.data.userId;
    if (!userId) return;
    try {
      const rooms = await chatRepo.listUserRooms(userId);
      const allowedRoomIds = new Set(rooms.map((r) => `room:${r.id}`));

      // Keluar dari room lama yang sudah tidak diikuti (mis. setelah di-kick)
      for (const roomName of socket.rooms) {
        if (roomName.startsWith("room:") && !allowedRoomIds.has(roomName)) {
          socket.leave(roomName);
        }
      }

      rooms.forEach((r) => socket.join(`room:${r.id}`));
    } catch (err) {
      console.error("Gagal join chat rooms:", err);
    }
  });

  socket.on("chat:leave_room", (payload) => {
    const roomId = typeof payload === "string" ? payload : payload?.room_id || payload?.roomId;
    if (!roomId) return;
    socket.leave(`room:${roomId}`);
  });

  socket.on("chat:typing", async ({ roomId, isTyping }) => {
    const userId = socket.data.userId;
    if (!userId || !roomId) return;
    const allowed = await chatRepo.isRoomMember(roomId, userId).catch(() => false);
    if (!allowed) return;
    socket.to(`room:${roomId}`).emit("chat:typing", {
      room_id: roomId,
      user_id: userId,
      is_typing: Boolean(isTyping)
    });
  });

  socket.on("chat:send", async (payload, ack) => {
    const userId = socket.data.userId;
    if (!userId) {
      if (typeof ack === "function") ack({ success: false, message: "Unauthorized" });
      return;
    }
    try {
      const {
        roomId,
        body,
        attachment,
        mentions,
        mentioned_user_ids,
        mention_all
      } = payload || {};

      const rawMentions = Array.isArray(mentions) && mentions.length
        ? mentions
        : (Array.isArray(mentioned_user_ids) ? mentioned_user_ids : []);

      const message = await chatRepo.createMessage(roomId, userId, {
        body,
        attachment,
        mentions: rawMentions,
        mention_all: Boolean(mention_all)
      });

      const memberIds = await chatRepo.getRoomMemberIds(roomId);
      Array.from(new Set(memberIds.map(String))).forEach((uid) => {
        io.to(`user:${uid}`).emit("message:new", message);
      });

      if (Array.isArray(message.mentioned_user_ids) && message.mentioned_user_ids.length) {
        const mentionPayload = {
          room_id: roomId,
          message_id: message.id,
          sender_id: message.sender_id,
          sender_name: message.sender_name,
          mention_all: Boolean(message.mention_all),
          body: message.body,
          created_at: message.created_at
        };
        Array.from(new Set(message.mentioned_user_ids.map(String))).forEach((uid) => {
          io.to(`user:${uid}`).emit("mention:new", mentionPayload);
        });
      }

      if (typeof ack === "function") ack({ success: true, data: message });
    } catch (err) {
      if (typeof ack === "function") ack({ success: false, message: err.message });
    }
  });

  socket.on("chat:read", async ({ roomId }, ack) => {
    const userId = socket.data.userId;
    if (!userId) {
      if (typeof ack === "function") ack({ success: false, message: "Unauthorized" });
      return;
    }
    try {
      const receipt = await chatRepo.markRoomRead(roomId, userId);
      const memberIds = await chatRepo.getRoomMemberIds(roomId);
      Array.from(new Set(memberIds.map(String))).forEach((uid) => {
        io.to(`user:${uid}`).emit("room:read", receipt);
      });
      io.to(`user:${userId}`).emit("mention:read", {
        room_id: roomId,
        unread_mention_ids: [],
        unread_mention_count: 0,
        first_unread_mention_id: null
      });
      if (typeof ack === "function") ack({ success: true, data: receipt });
    } catch (err) {
      if (typeof ack === "function") ack({ success: false, message: err.message });
    }
  });

  // --- SPREADSHEET EVENTS ---
  socket.on("join_spreadsheet", (spreadsheetId) => {
    socket.join(spreadsheetId);
    socket.emit("sync_locks", activeRowLocks[spreadsheetId] || {});
  });

  socket.on("lock_row", ({ spreadsheetId, rowIndex, user }) => {
    if (!activeRowLocks[spreadsheetId]) {
      activeRowLocks[spreadsheetId] = {};
    }

    for (const rIndex in activeRowLocks[spreadsheetId]) {
      if (activeRowLocks[spreadsheetId][rIndex].socketId === socket.id) {
        delete activeRowLocks[spreadsheetId][rIndex];
      }
    }

    activeRowLocks[spreadsheetId][rowIndex] = {
      userId: user.id,
      userName: user.name,
      socketId: socket.id
    };

    io.to(spreadsheetId).emit("sync_locks", activeRowLocks[spreadsheetId]);
  });

  socket.on("unlock_row", ({ spreadsheetId, rowIndex }) => {
    if (activeRowLocks[spreadsheetId] && activeRowLocks[spreadsheetId][rowIndex]) {
      if (activeRowLocks[spreadsheetId][rowIndex].socketId === socket.id) {
        delete activeRowLocks[spreadsheetId][rowIndex];
        io.to(spreadsheetId).emit("sync_locks", activeRowLocks[spreadsheetId]);
      }
    }
  });

  socket.on("spreadsheet_saved", ({ spreadsheetId }) => {
    if (activeRowLocks[spreadsheetId]) {
      delete activeRowLocks[spreadsheetId];
      io.to(spreadsheetId).emit("sync_locks", {});
    }
    socket.to(spreadsheetId).emit("refresh_spreadsheet");
  });

  // --- DISCONNECT ---
  socket.on("disconnect", () => {
    if (socket.data.userId) {
      const wentOffline = chatPresence.removeSocket(socket.data.userId, socket.id);
      if (wentOffline) {
        io.emit("user:status", { user_id: socket.data.userId, online: false });
      }
    }

    for (const spreadsheetId in activeRowLocks) {
      let updated = false;
      for (const rowIndex in activeRowLocks[spreadsheetId]) {
        if (activeRowLocks[spreadsheetId][rowIndex].socketId === socket.id) {
          delete activeRowLocks[spreadsheetId][rowIndex];
          updated = true;
        }
      }
      if (Object.keys(activeRowLocks[spreadsheetId]).length === 0) {
        delete activeRowLocks[spreadsheetId];
      }
      if (updated) {
        io.to(spreadsheetId).emit("sync_locks", activeRowLocks[spreadsheetId] || {});
      }
    }
    console.log("Client terputus:", socket.id);
  });
});

// =========================================================================

const PORT = process.env.PORT || 8090;
server.listen(PORT, () => {
  console.log(`Server & WebSocket running on port ${PORT}`);
});