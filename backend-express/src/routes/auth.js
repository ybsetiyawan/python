const express = require("express");
const router = express.Router();
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const { v4: uuidv4 } = require("uuid");
const pool = require("../config/db");
const authMiddleware = require("../middleware/authMiddleware"); // Pastikan path ini sesuai dengan letak middleware Anda

const JWT_SECRET = process.env.JWT_SECRET || "SUPER_SECRET_KEY";

/*
=================================
REGISTER USER
=================================
*/
router.post("/register", async (req, res) => {
  try {
    // 1. Pastikan data selalu dalam bentuk Array agar logikanya konsisten
    const users = Array.isArray(req.body) ? req.body : [req.body];

    // 2. Validasi awal: Cek apakah semua field di setiap user ada
    for (const user of users) {
      if (!user.name || !user.email || !user.password) {
        return res.status(400).json({ error: "Semua field wajib diisi (ada data tidak lengkap)" });
      }
    }

    const results = [];

    // 3. Proses setiap user dalam loop
    for (const user of users) {
      const { name, email, password } = user;

      // Cek email sudah ada?
      const existing = await pool.query(
        "SELECT id FROM users WHERE email = $1",
        [email]
      );

      if (existing.rows.length > 0) {
        return res.status(400).json({ error: `Email ${email} sudah terdaftar` });
      }

      // Hash password
      const hashedPassword = await bcrypt.hash(password, 10);

      // Insert ke database
      await pool.query(
        `INSERT INTO users(id, name, email, password)
         VALUES($1, $2, $3, $4)`,
        [uuidv4(), name, email, hashedPassword]
      );
      
      results.push(email);
    }

    return res.json({ 
      message: "Proses berhasil", 
      count: results.length,
      users: results 
    });

  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

/*
=================================
LOGIN USER
=================================
*/
router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body;

    const user = await pool.query(
      `SELECT
         u.id,
         u.name,
         u.email,
         u.password,
         u.stock_point_id,
         u.can_chats,
         u.can_create_group,
         sp.kode_spoint,
         sp.nama_spoint,
         sp.nama_cab,
         sp.area
       FROM users u
       LEFT JOIN stock_points sp ON sp.id = u.stock_point_id
       WHERE u.email = $1
         AND COALESCE(u.is_deleted, false) = false`,
      [email]
    );

    if (user.rows.length === 0) {
      return res.status(400).json({ error: "Email tidak ditemukan" });
    }

    const validPassword = await bcrypt.compare(
      password,
      user.rows[0].password
    );

    if (!validPassword) {
      return res.status(400).json({ error: "Password salah" });
    }

    const u = user.rows[0];

    // Generate JWT
    const token = jwt.sign(
      {
        id: u.id,
        email: u.email,
        can_chats: Boolean(u.can_chats),
        can_create_group: Boolean(u.can_create_group),
      },
      JWT_SECRET,
      { expiresIn: "5h" }
    );

    return res.json({
      message: "Login berhasil",
      token,
      user: {
        id: u.id,
        name: u.name,
        email: u.email,
        stock_point_id: u.stock_point_id,
        can_chats: Boolean(u.can_chats),
        can_create_group: Boolean(u.can_create_group),
        kode_spoint: u.kode_spoint,
        nama_spoint: u.nama_spoint,
        nama_cab: u.nama_cab,
        area: u.area,
        stock_point: u.stock_point_id
          ? {
              id: u.stock_point_id,
              kode_spoint: u.kode_spoint,
              nama_spoint: u.nama_spoint,
              nama_cab: u.nama_cab,
              area: u.area
            }
          : null
      }
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

/*
=================================
GET MENUS BY LOGGED-IN USER
=================================
*/
router.get("/menus", authMiddleware, async (req, res) => {
  try {
    // Ambil user id dari token yang sudah didecode oleh authMiddleware
    const userId = req.user?.id || req.user?.userId || null;

    if (!userId) {
      return res.status(401).json({ 
        success: false, 
        message: "Unauthorized: User ID tidak ditemukan dalam token" 
      });
    }

    // Query untuk mengambil menu sesuai user_menus
    const query = `
      SELECT m.* 
      FROM menus m
      JOIN user_menus um ON m.id = um.menu_id
      WHERE um.user_id = $1
      ORDER BY m.sort_order ASC
    `;

    const result = await pool.query(query, [userId]);

    return res.json({
      success: true,
      data: result.rows
    });

  } catch (err) {
    console.error("Error mengambil menu user:", err);
    return res.status(500).json({ 
      success: false, 
      error: err.message || "Internal Server Error" 
    });
  }
});

/*
=================================
GET ALL MENUS (For Dashboard Workspace / Admin)
=================================
*/
router.get("/menus/all", authMiddleware, async (req, res) => {
  try {
    const query = `
      SELECT id, name, path, icon, sort_order, is_publish, 
             description, icon_bg, badge_text, chip_color 
      FROM menus 
      WHERE is_publish = 'Y'
      ORDER BY sort_order ASC
    `;

    const result = await pool.query(query);

    return res.json({
      success: true,
      data: result.rows
    });

  } catch (err) {
    console.error("Error mengambil seluruh menu:", err);
    return res.status(500).json({ 
      success: false, 
      error: err.message || "Internal Server Error" 
    });
  }
});

module.exports = router;