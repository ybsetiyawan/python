const express = require('express');
const multer = require('multer');
const router = express.Router();

const authMiddleware = require('../middleware/authMiddleware');
const receiptController = require('../server/api/controllers/receiptController');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB untuk CSV/XLSX
});

const requiredHandlers = [
  'listReceipts',
  'getInbox',
  'getReceiptDetail',
  'createReceipt',
  'sendToReceiver',
  'addItems',
  'bulkImportInvoices',
  'confirmReceipt',
  'voidReceipt',
];

for (const name of requiredHandlers) {
  if (typeof receiptController[name] !== 'function') {
    throw new TypeError(`[receiptRoutes] Handler "${name}" is not a function`);
  }
}

router.use(authMiddleware);

router.get('/', receiptController.listReceipts);
router.get('/inbox', receiptController.getInbox);
router.get('/:id', receiptController.getReceiptDetail);
router.post('/', receiptController.createReceipt);
router.post('/:id/send', receiptController.sendToReceiver);
router.post('/:id/items', receiptController.addItems);
router.post('/:id/invoices/bulk', upload.single('file'), receiptController.bulkImportInvoices);
router.post('/:id/confirm', receiptController.confirmReceipt);
router.post('/:id/void', receiptController.voidReceipt);

module.exports = router;