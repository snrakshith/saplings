const rateLimit = require('express-rate-limit');
const express = require('express');
const router = express.Router();
router.use(rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: 'draft-7', legacyHeaders: false }));

const terminationRuleController = require('../../controllers/terminationRuleController');

router.get('/', terminationRuleController.getTerminationRules);
router.post('/', terminationRuleController.createTerminationRule);
router.put('/:id', terminationRuleController.updateTerminationRule);
router.delete('/:id', terminationRuleController.deleteTerminationRule);
router.post('/:id/test', terminationRuleController.testTerminationRule);

module.exports = router;
