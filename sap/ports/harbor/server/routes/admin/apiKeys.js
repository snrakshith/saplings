const rateLimit = require('express-rate-limit');
const express = require('express');
const router = express.Router();
router.use(rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: 'draft-7', legacyHeaders: false }));

const apiKeyController = require('../../controllers/apiKeyController');

// API Key management
router.get('/', apiKeyController.getAllApiKeys);
router.get('/:id', apiKeyController.getApiKeyById);
router.post('/', apiKeyController.createApiKey);
router.put('/:id/revoke', apiKeyController.revokeApiKey);
router.delete('/:id', apiKeyController.deleteApiKey);

module.exports = router;
