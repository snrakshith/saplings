const rateLimit = require('express-rate-limit');
const express = require('express');
const router = express.Router();
router.use(rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: 'draft-7', legacyHeaders: false }));

const ipRuleController = require('../../controllers/ipRuleController');

router.get('/', ipRuleController.getIpRules);
router.post('/', ipRuleController.createIpRule);
router.put('/:id', ipRuleController.updateIpRule);
router.delete('/:id', ipRuleController.deleteIpRule);
router.post('/block-ip', ipRuleController.blockIp);
router.post('/unblock-ip', ipRuleController.unblockIp);

module.exports = router;
