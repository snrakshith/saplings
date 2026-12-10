const rateLimit = require('express-rate-limit');
const express = require('express');
const router = express.Router();
router.use(rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: 'draft-7', legacyHeaders: false }));

const transformationController = require('../../controllers/transformationController');

router.get('/', transformationController.getTransformationRules);
router.post('/', transformationController.createTransformationRule);
router.put('/:id', transformationController.updateTransformationRule);
router.delete('/:id', transformationController.deleteTransformationRule);
router.post('/:id/test', transformationController.testTransformationRule);

module.exports = router;
