import rateLimit from 'express-rate-limit';
import { Router } from "express";
import {
  listTasks,
  getTask,
  createTask,
  updateTask,
  toggleComplete,
  toggleFavorite,
  duplicateTask,
  deleteTask,
  getTaskSummary,
} from "../controllers/task.controller.js";

const router = Router();
router.use(rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: 'draft-7', legacyHeaders: false }));


router.get("/", listTasks);
router.get("/summary", getTaskSummary);
router.get("/:id", getTask);
router.post("/", createTask);
router.patch("/:id", updateTask);
router.patch("/:id/complete", toggleComplete);
router.patch("/:id/favorite", toggleFavorite);
router.post("/:id/duplicate", duplicateTask);
router.delete("/:id", deleteTask);

export default router;
