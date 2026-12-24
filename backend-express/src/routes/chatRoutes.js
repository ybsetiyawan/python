const express = require('express');
const multer = require('multer');
const router = express.Router();
const chatController = require('../server/api/controllers/chatController');
const authMiddleware = require('../middleware/authMiddleware');

router.use(authMiddleware);

function withUpload(middleware) {
  return (req, res, next) => {
    const contentType = String(req.headers['content-type'] || '');
    if (!contentType.includes('multipart/form-data')) {
      return next();
    }

    middleware(req, res, (err) => {
      if (!err) return next();

      if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({
          success: false,
          message: 'Ukuran gambar maksimal 5 MB'
        });
      }

      if (err?.message === 'INVALID_ATTACHMENT') {
        return res.status(400).json({
          success: false,
          message: 'Hanya file gambar (PNG, JPG, WEBP, GIF) yang diizinkan'
        });
      }

      if (err instanceof multer.MulterError) {
        return res.status(400).json({
          success: false,
          message: err.message || 'Gagal memproses file upload'
        });
      }

      return next(err);
    });
  };
}

router.get('/me', chatController.getMyAccess);
router.get('/users', chatController.listUsers);
router.get('/online', chatController.getOnlineUsers);

router.get('/rooms', chatController.listRooms);
router.post('/rooms/direct', chatController.createDirectRoom);
router.post('/rooms/group', chatController.createGroupRoom);

router.post('/rooms/:roomId/members', chatController.addGroupMembers);
router.delete('/rooms/:roomId/members/:targetUserId', chatController.kickGroupMember);

router.get('/rooms/:roomId/messages', chatController.getMessages);
router.get('/rooms/:roomId/unread-mentions', chatController.getUnreadMentions);
router.post('/rooms/:roomId/mentions/:messageId/read', chatController.markMentionRead);

router.post(
  '/rooms/:roomId/upload',
  withUpload(chatController.uploadAttachmentMiddleware),
  chatController.uploadAttachment
);
router.post(
  '/rooms/:roomId/messages',
  withUpload(chatController.uploadAttachmentMiddleware),
  chatController.sendMessage
);
router.post('/rooms/:roomId/read', chatController.markRead);

module.exports = router;