const { UserRepository } = require('../../repository/userRepository');
const { v4: uuidv4 } = require('uuid');
const bcrypt = require('bcrypt');

class UserController {
  // Ambil semua user (Hanya yang belum dihapus)
  static async getAllUsers(req, res) {
    try {
      const users = await UserRepository.findAll();
      return res.json({ success: true, data: users });
    } catch (err) {
      console.error("Error getAllUsers:", err);
      return res.status(500).json({ success: false, error: err.message });
    }
  }
  // Daftar akun yang diizinkan approve/menerima BAST
  static async getReceiptApprovers(req, res) {
    try {
      const approvers = await UserRepository.findReceiptApprovers();
      return res.json({
        success: true,
        data: approvers,
      });
    } catch (err) {
      console.error('Error getReceiptApprovers:', err);
      return res.status(500).json({
        success: false,
        error: err.message || 'Gagal memuat daftar akun penerima',
      });
    }
  }

  // Ambil detail user berdasarkan ID
  static async getUserById(req, res) {
    try {
      const { id } = req.params;
      const user = await UserRepository.findById(id);
      
      if (!user) {
        return res.status(404).json({ success: false, error: "User tidak ditemukan" });
      }

      return res.json({ success: true, data: user });
    } catch (err) {
      console.error("Error getUserById:", err);
      return res.status(500).json({ success: false, error: err.message });
    }
  }

  // Tambah User Baru (Mendukung data tunggal maupun banyak/bulk sekaligus)
 static async createUser(req, res) {
    try {
      const users = Array.isArray(req.body) ? req.body : [req.body];

      for (const user of users) {
        if (!user.name || !user.email || !user.password) {
          return res.status(400).json({ success: false, error: "Semua field wajib diisi (ada data tidak lengkap)" });
        }
      }

      const results = [];
      const skipped = [];

      for (const user of users) {
        const email = user.email.toLowerCase().trim();
        const { name, password } = user;
        const canApproveReceipt = Boolean(
          user.can_approve_receipt ?? user.canApproveReceipt ?? false
        );
        const canChats = Boolean(
          user.can_chats ?? user.canChats ?? false
        );
        const canCreateGroup = Boolean(
          user.can_create_group ?? user.canCreateGroup ?? false
        );

        const rawStockPointId = user.stock_point_id ?? user.stockPointId;
        const stockPointId =
          rawStockPointId !== undefined && rawStockPointId !== null && rawStockPointId !== ''
            ? Number(rawStockPointId)
            : null;

        try {
          // Cek apakah email sudah terdaftar di database
          const existingUser = await UserRepository.findByEmail(email);
          if (existingUser) {
            // Lewati (skip) jika sudah ada dan catat sebagai data yang dilewati
            skipped.push({ email, reason: "Email sudah terdaftar" });
            continue;
          }

          const saltRounds = 10;
          const hashedPassword = await bcrypt.hash(password, saltRounds);

          const newUser = {
            id: uuidv4(),
            name,
            email,
            hashedPassword,
            canApproveReceipt,
            canChats,
            canCreateGroup,
            stockPointId: Number.isFinite(stockPointId) ? stockPointId : null
          };

          // Otomatis tersimpan dan mendapat akses menu Dashboard
          const created = await UserRepository.create(newUser);
          results.push(created);

        } catch (innerErr) {
          // Jika terjadi error saat proses insert (misal duplikat tak terduga), lewati dan catat
          if (innerErr.code === '23505') {
            skipped.push({ email, reason: "Duplicate key violation" });
          } else {
            // Lempar kembali jika error server lainnya
            throw innerErr;
          }
        }
      }

      return res.status(201).json({
        success: true,
        message: `Berhasil menambahkan ${results.length} user (${skipped.length} data dilewati karena duplikat).`,
        count: results.length,
        skipped_count: skipped.length,
        skipped_data: skipped,
        data: Array.isArray(req.body) ? results : (results[0] || null)
      });

    } catch (err) {
      console.error("Error createUser:", err);
      return res.status(500).json({ success: false, error: err.message });
    }
  }

  // Update User
  static async updateUser(req, res) {
    try {
      const { id } = req.params;
      const { name, email, password } = req.body;
      const rawCanApprove = req.body.can_approve_receipt ?? req.body.canApproveReceipt;
      const canApproveReceipt =
        typeof rawCanApprove === 'boolean'
          ? rawCanApprove
          : rawCanApprove === 'true'
            ? true
            : rawCanApprove === 'false'
              ? false
              : undefined;

      const canChats = Boolean(
        req.body.can_chats ?? req.body.canChats ?? false
      );
      const canCreateGroup = Boolean(
        req.body.can_create_group ?? req.body.canCreateGroup ?? false
      );

      const hasStockPointField =
        Object.prototype.hasOwnProperty.call(req.body, 'stock_point_id') ||
        Object.prototype.hasOwnProperty.call(req.body, 'stockPointId');
      const rawStockPointId = req.body.stock_point_id ?? req.body.stockPointId;

      let stockPointId = undefined;
      if (hasStockPointField) {
        if (rawStockPointId === null || rawStockPointId === '') {
          stockPointId = null;
        } else {
          const parsed = Number(rawStockPointId);
          stockPointId = Number.isFinite(parsed) ? parsed : null;
        }
      }

      const existingUser = await UserRepository.findById(id);
      if (!existingUser) {
        return res.status(404).json({ success: false, error: "User tidak ditemukan" });
      }

      if (email && email !== existingUser.email) {
        const emailCheck = await UserRepository.findByEmail(email);
        if (emailCheck) {
          return res.status(400).json({ success: false, error: "Email sudah digunakan oleh user lain" });
        }
      }

      let hashedPassword = null;
      if (password) {
        const saltRounds = 10;
        hashedPassword = await bcrypt.hash(password, saltRounds);
      }

      const updateData = {
        name: name !== undefined ? name : null,
        email: email !== undefined ? email : null,
        hashedPassword,
        canApproveReceipt,
        canChats,
        canCreateGroup,
        stockPointId
      };

      const updated = await UserRepository.update(id, updateData);
      return res.json({
        success: true,
        message: "User berhasil diperbarui",
        data: updated
      });
    } catch (err) {
      console.error("Error updateUser:", err);
      return res.status(500).json({ success: false, error: err.message });
    }
  }

  // Hapus User (Soft Delete -> is_deleted = true)
  static async deleteUser(req, res) {
    try {
      const { id } = req.params;

      const existingUser = await UserRepository.findById(id);
      if (!existingUser) {
        return res.status(404).json({ success: false, error: "User tidak ditemukan atau sudah dihapus" });
      }

      await UserRepository.delete(id);
      return res.json({
        success: true,
        message: "User berhasil dihapus"
      });
    } catch (err) {
      console.error("Error deleteUser:", err);
      return res.status(500).json({ success: false, error: err.message });
    }
  }
}

module.exports = UserController;