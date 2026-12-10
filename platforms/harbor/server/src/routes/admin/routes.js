const rateLimit = require('express-rate-limit');
const express = require('express');
const router = express.Router();
router.use(rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: 'draft-7', legacyHeaders: false }));

const routeController = require('../../controllers/routeController');

// Routes management
router.get('/', routeController.getAllRoutes);
router.get('/:id', routeController.getRouteById);
router.post('/', routeController.createRoute);
router.put('/:id', routeController.updateRoute);
router.delete('/:id', routeController.deleteRoute);
router.patch('/:id/status', routeController.toggleRouteStatus);

module.exports = router;
