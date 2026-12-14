const rateLimit = require('express-rate-limit');
const express = require('express');
const router = express.Router();
router.use(rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: 'draft-7', legacyHeaders: false }));

const geoRuleController = require('../../controllers/geoRuleController');

router.get('/', geoRuleController.getGeoRules);
router.post('/', geoRuleController.createGeoRule);
router.put('/:id', geoRuleController.updateGeoRule);
router.delete('/:id', geoRuleController.deleteGeoRule);

module.exports = router;
