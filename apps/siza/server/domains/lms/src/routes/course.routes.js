import rateLimit from 'express-rate-limit';
import { Router } from 'express';
import {
  addChapter,
  addSection,
  createCourse,
  deleteChapter,
  deleteCourse,
  deleteSection,
  enrollInCourse,
  getCourseById,
  getCourses,
  updateChapter,
  updateCourse,
  updateCourseStatus,
  updateSection,
} from '../controllers/course.controller.js';
import { workspaceAuth, workspaceAuthor } from '../middleware/workspace-auth.js';
import { validateBody } from '../utils/validate.js';
import {
  chapterCreateSchema,
  chapterUpdateSchema,
  courseCreateSchema,
  courseEnrollSchema,
  courseStatusSchema,
  courseUpdateSchema,
  sectionCreateSchema,
  sectionUpdateSchema,
} from '../validation/course.schema.js';

const router = Router();
router.use(rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: 'draft-7', legacyHeaders: false }));


router.use(workspaceAuth);
router.route('/').get(getCourses).post(workspaceAuthor, validateBody(courseCreateSchema), createCourse);
router.route('/:id').get(getCourseById).put(workspaceAuthor, validateBody(courseUpdateSchema), updateCourse).delete(workspaceAuthor, deleteCourse);
router.patch('/:id/status', workspaceAuthor, validateBody(courseStatusSchema), updateCourseStatus);
router.post('/:id/enroll', validateBody(courseEnrollSchema), enrollInCourse);
router.post('/:id/chapters', workspaceAuthor, validateBody(chapterCreateSchema), addChapter);
router.patch('/:id/chapters/:chapterId', workspaceAuthor, validateBody(chapterUpdateSchema), updateChapter);
router.delete('/:id/chapters/:chapterId', workspaceAuthor, deleteChapter);
router.post('/:id/chapters/:chapterId/sections', workspaceAuthor, validateBody(sectionCreateSchema), addSection);
router.patch('/:id/chapters/:chapterId/sections/:sectionId', workspaceAuthor, validateBody(sectionUpdateSchema), updateSection);
router.delete('/:id/chapters/:chapterId/sections/:sectionId', workspaceAuthor, deleteSection);
export default router;
