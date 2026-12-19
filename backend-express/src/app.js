require("dotenv").config();
const express = require("express");
const cors = require("cors");
const path = require("path");
const http = require("http");
const { Server } = require("socket.io");

const app = express();

// Buat HTTP Server dari aplikasi Express
const server = http.createServer(app);

// Parse daftar origin CORS (mendukung koma-separated di .env, default * atau localhost:3000)
const rawCorsOrigin = (process.env.CORS_ORIGIN || "").trim();
const allowAllOrigins = !rawCorsOrigin || rawCorsOrigin === "*";
const allowedOrigins = rawCorsOrigin
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const isOriginAllowed = (origin) => {
  if (!origin || allowAllOrigins) return true;
  return allowedOrigins.includes(origin);
};

// Inisialisasi Socket.io dengan CORS yang disamakan dengan Express
const io = new Server(server, {
  cors: {
    origin: allowAllOrigins ? "*" : allowedOrigins,
    credentials: !allowAllOrigins,
  },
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

app.set("trust proxy", true);

// 1. CORS harus di paling atas sebelum body parser & routes
const corsOptions = {
  origin(origin, callback) {
    if (isOriginAllowed(origin)) {
      return callback(null, true);
    }
    const err = new Error(`Origin ${origin} tidak diizinkan oleh CORS`);
    err.status = 403;
    return callback(err);
  },
  credentials: !allowAllOrigins,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With"],
};

app.use(cors(corsOptions));
app.options(/.*/, cors(corsOptions));

// 2. Naikkan batas JSON & URL-encoded untuk impor massal (>500 baris)
app.use(express.json({ limit: "15mb" }));
app.use(express.urlencoded({ extended: true, limit: "15mb" }));

// =========================================================================
// STATIC FILES (Dua lokasi terpisah agar OCR & Form tidak saling ganggu)
// =========================================================================
app.use(
  "/uploads",
  express.static(path.join(__dirname, "..", "public", "uploads")),
);
app.use("/uploads", express.static(path.join(__dirname, "..", "uploads")));

// =========================================================================
// API ROUTES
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

app.get("/", (req, res) => {
  res.send("Express Server Running 🚀");
});

// =========================================================================
// LOGIKA SOCKET.IO UNTUK KOLABORASI REAL-TIME SPREADSHEET
// =========================================================================
const activeRowLocks = {};

io.on("connection", (socket) => {
  console.log("Client terhubung via WebSocket:", socket.id);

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
      socketId: socket.id,
    };

    io.to(spreadsheetId).emit("sync_locks", activeRowLocks[spreadsheetId]);
  });

  socket.on("unlock_row", ({ spreadsheetId, rowIndex }) => {
    if (
      activeRowLocks[spreadsheetId] &&
      activeRowLocks[spreadsheetId][rowIndex]
    ) {
      if (activeRowLocks[spreadsheetId][rowIndex].socketId === socket.id) {
        delete activeRowLocks[spreadsheetId][rowIndex];
        io.to(spreadsheetId).emit("sync_locks", activeRowLocks[spreadsheetId]);
      }
    }
  });

  socket.on("disconnect", () => {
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
        io.to(spreadsheetId).emit(
          "sync_locks",
          activeRowLocks[spreadsheetId] || {},
        );
      }
    }
    console.log("Client terputus:", socket.id);
  });

  socket.on("spreadsheet_saved", ({ spreadsheetId }) => {
    if (activeRowLocks[spreadsheetId]) {
      delete activeRowLocks[spreadsheetId];
      io.to(spreadsheetId).emit("sync_locks", {});
    }
    socket.to(spreadsheetId).emit("refresh_spreadsheet");
  });
});

// =========================================================================
// ERROR HANDLER GLOBAL (Selalu sertakan header CORS agar error tidak diblokir)
// =========================================================================
app.use((err, req, res, next) => {
  const origin = req.headers.origin;
  if (origin && isOriginAllowed(origin)) {
    res.setHeader(
      "Access-Control-Allow-Origin",
      allowAllOrigins ? "*" : origin,
    );
    res.setHeader("Vary", "Origin");
    if (!allowAllOrigins) {
      res.setHeader("Access-Control-Allow-Credentials", "true");
    }
  }

  if (err?.type === "entity.too.large" || err?.status === 413) {
    return res.status(413).json({
      success: false,
      code: "PAYLOAD_TOO_LARGE",
      message: "Ukuran data JSON melebihi batas server (maks. 15 MB).",
    });
  }

  if (err instanceof SyntaxError && err.status === 400 && "body" in err) {
    return res.status(400).json({
      success: false,
      code: "INVALID_JSON",
      message: "Format JSON tidak valid.",
    });
  }

  const status = err?.status || err?.statusCode || 500;
  return res.status(status).json({
    success: false,
    code: err?.code || "INTERNAL_SERVER_ERROR",
    message: err?.message || "Terjadi kesalahan pada server.",
  });
});

// =========================================================================

const PORT = process.env.PORT || 8090;
server.listen(PORT, () => {
  console.log(`Server & WebSocket running on port ${PORT}`);
});
