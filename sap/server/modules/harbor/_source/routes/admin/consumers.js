const rateLimit = require('express-rate-limit');
const express = require('express');
const router = express.Router();
router.use(rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: 'draft-7', legacyHeaders: false }));

const consumerController = require('../../controllers/consumerController');

// Consumer management
router.get('/', consumerController.getAllConsumers);
router.get('/:id', consumerController.getConsumerById);
router.post('/', consumerController.createConsumer);
router.put('/:id', consumerController.updateConsumer);
router.delete('/:id', consumerController.deleteConsumer);

module.exports = router;
