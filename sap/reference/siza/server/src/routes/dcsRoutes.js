import rateLimit from 'express-rate-limit';
import express from "express";
import {
  getFlagStatus,
  createOrUpdateFlag,
  mapFlagToAccount,
  getAllFlags,
} from "../controllers/dcsController.js";

const router = express.Router();
router.use(rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: 'draft-7', legacyHeaders: false }));


router.get("/flags", getAllFlags);
http://localhost:5000/api/dcs/status?flag=enableSearch&tenant=school_001
router.get("/status", getFlagStatus);
router.post("/", createOrUpdateFlag);
router.put("/map", mapFlagToAccount);
export default router;
