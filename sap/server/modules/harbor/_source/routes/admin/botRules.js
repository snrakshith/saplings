const rateLimit = require('express-rate-limit');
const express = require('express');
const router = express.Router();
router.use(rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: 'draft-7', legacyHeaders: false }));

const botRuleController = require('../../controllers/botRuleController');

router.get('/', botRuleController.getBotRules);
router.get('/stats', botRuleController.getBotRuleStats);
router.post('/', botRuleController.createBotRule);
router.put('/:id', botRuleController.updateBotRule);
router.delete('/:id', botRuleController.deleteBotRule);

module.exports = router;
