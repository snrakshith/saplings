import rateLimit from 'express-rate-limit';
import { Router } from 'express';
import { registerUser, loginUser, getProfile } from '../controllers/authController.js';
import { protect } from '../middleware/authMiddleware.js';

const router = Router();
router.use(rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false }));


router.post('/register', registerUser);
router.post('/login', loginUser);
router.get('/me', protect, getProfile);

export default router;
