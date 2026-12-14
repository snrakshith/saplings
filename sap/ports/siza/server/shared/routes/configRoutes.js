import rateLimit from 'express-rate-limit';
import express from "express";
import {
  createConfig,
  getLatestConfigByName,
  updateConfigByName,
  getAllConfigs,
} from "../controllers/configController.js";

const router = express.Router();
router.use(rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: 'draft-7', legacyHeaders: false }));


// Get all configs
router.get("/", getAllConfigs);

// Create new config
router.post("/", createConfig);

// Get latest config
router.get("/:name/latest", getLatestConfigByName);

// Update config
router.put("/:name", updateConfigByName);

export default router;
