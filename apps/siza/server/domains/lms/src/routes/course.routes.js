import rateLimit from 'express-rate-limit';
import {Course} from '../models/course.model.js';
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
import { workspaceAuthor } from '../middleware/workspace-auth.js';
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



router.get('/references/:id',async(req,res,next)=>{
 try{
  if(!/^[a-f0-9]{24}$/i.test(req.params.id))return res.status(400).json({message:'Invalid reference'});
  const course=await Course.findOne({_id:req.params.id,organizationId:req.workspaceActor.org,status:'published',deletedAt:{$exists:false}}).select('_id organizationId').lean();
  if(!course)return res.status(404).json({message:'Reference not found'});
  res.json({id:String(course._id),organizationId:course.organizationId});
 }catch(e){next(e);}
});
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
