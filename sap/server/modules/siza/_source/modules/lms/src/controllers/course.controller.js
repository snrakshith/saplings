import mongoose from 'mongoose';

import {event,pending} from '../../../../src/workspace-events.cjs';
import { Course } from '../models/course.model.js';

function publicCourse(doc,actor){
  const course=doc.toObject();
  const enrolled=(course.students??[]).includes(actor.sub);
  course.enrolled=enrolled;
  course.enrollmentPending=(course.pendingStudents??[]).includes(actor.sub);
  delete course.pendingStudents;
  delete course.assessment;
  delete course.workspaceEvents;
  delete course.students;
  delete course.reviews;
  delete course.organizationId;
  // Never expose unpublished sections or other learners' enrollment identifiers.
  course.chapters=(course.chapters??[]).filter(chapter=>!chapter.deletedAt).map(chapter=>({...chapter,sections:(chapter.sections??[]).filter(section=>section.status==='published'&&!section.deletedAt).map(section=>{if(enrolled||section.isPreview)return section;const {video,pdf,image,...meta}=section;return meta;})}));
  return course;
}
const parsePaginationParams = (req) => {
  const page = Math.max(Number(req.query.page) || 1, 1);
  const limit = Math.min(Math.max(Number(req.query.limit) || 10, 1), 100);
  const skip = (page - 1) * limit;

  return { page, limit, skip };
};

export const createCourse = async (req, res, next) => {
  try {
    const course = await Course.create({...req.validatedBody,organizationId:req.workspaceActor.org,instructors:[req.workspaceActor.sub],status:'draft',reviewStatus:'draft'});
    res.status(201).json(course);
  } catch (error) {
    next(error);
  }
};

export const getCourses = async (req, res, next) => {
  try {
    const { skip, limit, page } = parsePaginationParams(req);
    const filters = { organizationId:req.workspaceActor.org, deletedAt: { $exists: false } };
    if ((req.query.status !== undefined && typeof req.query.status !== 'string') || (req.query.search !== undefined && typeof req.query.search !== 'string') || (req.query.category !== undefined && typeof req.query.category !== 'string')) return res.status(400).json({ message: 'Invalid course query' });

    if (req.user?.role !== 'admin') {
      filters.status = 'published';
    } else if (req.query.status) {
      if (req.query.status === 'published') filters.status = 'published';
      else if (req.query.status === 'draft') filters.status = 'draft';
      else if (req.query.status === 'unpublish') filters.status = 'unpublish';
      else return res.status(400).json({ message: 'Invalid course status' });
    }

    if (req.query.search) {
      filters.$text = { $search: req.query.search };
    }

    if (req.query.category) {
      filters.category = { $eq: req.query.category };
    }

    const [courses, total] = await Promise.all([
      Course.find(filters).skip(skip).limit(limit).sort({ createdAt: -1 }),
      Course.countDocuments(filters),
    ]);

    res.json({
      data: req.user?.role==='admin'?courses:courses.map(c=>publicCourse(c,req.workspaceActor)),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    });
  } catch (error) {
    next(error);
  }
};

export const getCourseById = async (req, res, next) => {
  try {
    const course = await Course.findOne({ _id: req.params.id, organizationId:req.workspaceActor.org, deletedAt: { $exists: false }, ...(req.user?.role === 'admin' ? {} : {status:'published'}) });

    if (!course) {
      return res.status(404).json({ message: 'Course not found' });
    }

    res.json(req.user?.role==='admin'?{...course.toObject(),enrolled:course.students.includes(req.workspaceActor.sub),enrollmentPending:course.pendingStudents.includes(req.workspaceActor.sub)}:publicCourse(course,req.workspaceActor));
  } catch (error) {
    next(error);
  }
};

export const addChapter = async (req, res, next) => {
  try {
    const { id: courseId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(courseId)) {
      return res.status(400).json({ message: 'Invalid course ID' });
    }

    const course = await Course.findOne({ _id: courseId, organizationId:req.workspaceActor.org, deletedAt: { $exists: false } });

    if (!course) {
      return res.status(404).json({ message: 'Course not found' });
    }

    const chapterPayload = req.validatedBody ?? req.body;
    const nextOrder = typeof chapterPayload.order === 'number' ? chapterPayload.order : course.chapters.length;

    course.chapters.push({ ...chapterPayload, order: nextOrder });
    course.status='draft';course.reviewStatus='draft';course.contentRevision+=1;
    await course.save();

    res.status(201).json(course);
  } catch (error) {
    next(error);
  }
};

export const updateChapter = async (req, res, next) => {
  try {
    const { id: courseId, chapterId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(courseId)) {
      return res.status(400).json({ message: 'Invalid course ID' });
    }

    if (!mongoose.Types.ObjectId.isValid(chapterId)) {
      return res.status(400).json({ message: 'Invalid chapter ID' });
    }

    const course = await Course.findOne({ _id: courseId, organizationId:req.workspaceActor.org, 'chapters._id': chapterId, deletedAt: { $exists: false } });

    if (!course) {
      return res.status(404).json({ message: 'Chapter not found' });
    }

    const chapter = course.chapters.id(chapterId);

    Object.assign(chapter, req.validatedBody ?? req.body);
    course.status='draft';course.reviewStatus='draft';course.contentRevision+=1;
    await course.save();

    res.json(course);
  } catch (error) {
    next(error);
  }
};

export const deleteChapter = async (req, res, next) => {
  try {
    const { id: courseId, chapterId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(courseId)) {
      return res.status(400).json({ message: 'Invalid course ID' });
    }

    const course = await Course.findOne({ _id: courseId, organizationId:req.workspaceActor.org, 'chapters._id': chapterId, deletedAt: { $exists: false } });

    if (!course) {
      return res.status(404).json({ message: 'Chapter not found' });
    }

    course.chapters.id(chapterId)?.deleteOne();
    course.status='draft';course.reviewStatus='draft';course.contentRevision+=1;
    await course.save();

    res.json(course);
  } catch (error) {
    next(error);
  }
};

export const addSection = async (req, res, next) => {
  try {
    const { id: courseId, chapterId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(courseId)) {
      return res.status(400).json({ message: 'Invalid course ID' });
    }

    const course = await Course.findOne({ _id: courseId, organizationId:req.workspaceActor.org, 'chapters._id': chapterId, deletedAt: { $exists: false } });

    if (!course) {
      return res.status(404).json({ message: 'Chapter not found' });
    }

    const chapter = course.chapters.id(chapterId);
    chapter.sections.push(req.validatedBody ?? req.body);

    course.status='draft';course.reviewStatus='draft';course.contentRevision+=1;
    await course.save();

    res.status(201).json(course);
  } catch (error) {
    next(error);
  }
};

export const updateSection = async (req, res, next) => {
  try {
    const { id: courseId, chapterId, sectionId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(courseId)) {
      return res.status(400).json({ message: 'Invalid course ID' });
    }

    const course = await Course.findOne({ _id: courseId, organizationId:req.workspaceActor.org, 'chapters._id': chapterId, deletedAt: { $exists: false } });

    if (!course) {
      return res.status(404).json({ message: 'Chapter not found' });
    }

    const chapter = course.chapters.id(chapterId);
    const section = chapter.sections.id(sectionId);

    if (!section) {
      return res.status(404).json({ message: 'Section not found' });
    }

    Object.assign(section, req.validatedBody ?? req.body);
    course.status='draft';course.reviewStatus='draft';course.contentRevision+=1;
    await course.save();

    res.json(course);
  } catch (error) {
    next(error);
  }
};

export const deleteSection = async (req, res, next) => {
  try {
    const { id: courseId, chapterId, sectionId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(courseId)) {
      return res.status(400).json({ message: 'Invalid course ID' });
    }

    const course = await Course.findOne({ _id: courseId, organizationId:req.workspaceActor.org, 'chapters._id': chapterId, deletedAt: { $exists: false } });

    if (!course) {
      return res.status(404).json({ message: 'Chapter not found' });
    }

    const chapter = course.chapters.id(chapterId);
    const section = chapter.sections.id(sectionId);

    if (!section) {
      return res.status(404).json({ message: 'Section not found' });
    }

    section.deleteOne();
    course.status='draft';course.reviewStatus='draft';course.contentRevision+=1;
    await course.save();

    res.json(course);
  } catch (error) {
    next(error);
  }
};

export const updateCourse = async (req, res, next) => {
  try {
    const updatedCourse = await Course.findOneAndUpdate(
      { _id: req.params.id, organizationId:req.workspaceActor.org, deletedAt: { $exists: false } },
      {$set:{...Object.fromEntries(Object.entries(req.validatedBody??{}).filter(([key])=>!['instructors','status'].includes(key))),status:'draft',reviewStatus:'draft'},$inc:{contentRevision:1,__v:1}},
      { new: true, runValidators: true }
    );

    if (!updatedCourse) {
      return res.status(404).json({ message: 'Course not found' });
    }

    res.json(updatedCourse);
  } catch (error) {
    next(error);
  }
};

export const deleteCourse = async (req, res, next) => {
  try {
    const deletedCourse = await Course.findOneAndUpdate(
      { _id: req.params.id, organizationId:req.workspaceActor.org, deletedAt: { $exists: false } },
      {$set:{deletedAt:new Date()},$inc:{__v:1}},
      { new: true }
    );

    if (!deletedCourse) {
      return res.status(404).json({ message: 'Course not found' });
    }

    res.json({ message: 'Course deleted successfully' });
  } catch (error) {
    next(error);
  }
};

export const updateCourseStatus = async (req, res, next) => {
  try {
    const { status } = req.validatedBody ?? req.body;
    if (typeof status !== 'string') return res.status(400).json({ message: 'Invalid course status' });

    const course = await Course.findOneAndUpdate(
      { _id: req.params.id, organizationId:req.workspaceActor.org, deletedAt: { $exists: false } },
      {$set:{status:status==='published'?'draft':status,reviewStatus:status==='published'?'pending':'draft'},$inc:{__v:1}},
      { new: true,runValidators:true }
    );

    if (!course) {
      return res.status(404).json({ message: 'Course not found' });
    }

    res.json(course);
  } catch (error) {
    next(error);
  }
};

export const enrollInCourse = async (req, res, next) => {
  try {
    const { studentId: payloadStudentId } = req.validatedBody ?? req.body;
    const ownId=req.user?._id?.toString();
    if(!ownId || (payloadStudentId && payloadStudentId!==ownId))return res.status(403).json({message:'Cannot enroll another learner'});
    const studentObjectId = payloadStudentId || ownId;

    if (!studentObjectId) {
      return res.status(400).json({ message: 'studentId is required' });
    }

    const course = await Course.findOne({ _id: req.params.id, organizationId:req.workspaceActor.org,status:'published', deletedAt: { $exists: false } });

    if (!course) {
      return res.status(404).json({ message: 'Course not found' });
    }

    if(course.enrollmentMode==='approval'||course.price>0){
      if(course.students.includes(studentObjectId))return res.json(publicCourse(course,req.workspaceActor));
      const requested=await Course.findOneAndUpdate({_id:course._id,organizationId:req.workspaceActor.org,status:'published',students:{$ne:studentObjectId},deletedAt:{$exists:false}},{$addToSet:{pendingStudents:studentObjectId},$inc:{__v:1}},{new:true});
      if(!requested)return res.status(409).json({message:'Enrollment changed; retry'});
      return res.status(202).json(publicCourse(requested,req.workspaceActor));
    }
    const updated=await Course.findOneAndUpdate({_id:course._id,organizationId:req.workspaceActor.org,status:'published',students:{$ne:studentObjectId},deletedAt:{$exists:false},enrollmentMode:'open',price:{$lte:0}},{$addToSet:{students:studentObjectId},$inc:{enrollments:1,__v:1},$push:{workspaceEvents:pending(event('lms',req.workspaceActor.org,studentObjectId,course._id,'course.enrolled'))}},{new:true});
    const current=updated??await Course.findOne({_id:course._id,organizationId:req.workspaceActor.org,status:'published',deletedAt:{$exists:false}});
    if(!current)return res.status(404).json({message:'Course not found'});
    if(!current.students.includes(studentObjectId))return res.status(409).json({message:'Enrollment policy changed; retry'});
    res.json(publicCourse(current,req.workspaceActor));
  } catch (error) {
    next(error);
  }
};
