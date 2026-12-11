import rateLimit from 'express-rate-limit';
import express from 'express';
import Form, { IForm } from '../models/Form';
import {event,pending} from '../../../../src/workspace-events.cjs';
import { requireForms } from '../workspace-auth';

const router = express.Router();
router.use(rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: 'draft-7', legacyHeaders: false }));


// Get all forms
router.get('/', requireForms('read'), async (req, res) => {
  try {
    const forms = await Form.find({organizationId:res.locals.organizationId,archived:{$ne:true}}).sort({ createdAt: -1 });
    res.json(forms);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch forms' });
  }
});

// Explicit public read never exposes draft content or tenant metadata.
router.get('/public/:id', async(req,res)=>{
  try{
    const form=await Form.findOne({_id:req.params.id,'settings.isPublished':true,organizationId:{$type:'string'},archived:{$ne:true}}).select('title description questions settings');
    if(!form)return res.status(404).json({error:'Form not found'});
    res.json(form);
  }catch{return res.status(404).json({error:'Form not found'});}
});
router.get('/references/:id',requireForms('read'),async(req,res)=>{
 try{
  if(!/^[a-f0-9]{24}$/i.test(req.params.id))return res.status(400).json({error:'invalid_reference'});
  const form=await Form.findOne({_id:req.params.id,organizationId:res.locals.organizationId,archived:{$ne:true},'settings.isPublished':true}).select('_id organizationId').lean();
  if(!form)return res.status(404).json({error:'reference_not_found'});
  res.json({id:String(form._id),organizationId:form.organizationId});
 }catch{return res.status(503).json({error:'reference_unavailable'});}
});
// Get a specific form by ID
router.get('/:id', requireForms('read'), async (req, res) => {
  try {
    const form = await Form.findOne({_id:req.params.id,organizationId:res.locals.organizationId,archived:{$ne:true}});
    if (!form) {
      return res.status(404).json({ error: 'Form not found' });
    }
    res.json(form);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch form' });
  }
});

// Create a new form
router.post('/', requireForms('write'), async (req, res) => {
  try {
    const { title, description, questions, settings } = req.body;
    
    const form = new Form({
      organizationId:res.locals.organizationId,ownerId:res.locals.actorId,
      title,
      description,
      questions: questions || [],
      settings: {
        allowMultipleResponses: true,
        collectEmail: false,
        showProgressBar: true,
        ...settings,
        isPublished: false
      }
    });

    await form.save();
    res.status(201).json(form);
  } catch (error) {
    res.status(500).json({ error: 'Failed to create form' });
  }
});

// Update a form
router.put('/:id', requireForms('write'), async (req, res) => {
  try {
    const { title, description, questions, settings } = req.body;
    
    const form = await Form.findOneAndUpdate(
      {_id:req.params.id,organizationId:res.locals.organizationId,archived:{$ne:true}},
      {
        title,
        description,
        questions,
        ...(settings ? Object.fromEntries(Object.entries(settings).filter(([key])=>['allowMultipleResponses','collectEmail','showProgressBar'].includes(key)).map(([key,value])=>['settings.'+key,value])) : {})
      },
      { new: true, runValidators:true }
    );

    if (!form) {
      return res.status(404).json({ error: 'Form not found' });
    }

    res.json(form);
  } catch (error) {
    res.status(500).json({ error: 'Failed to update form' });
  }
});

// Publish/unpublish a form
router.patch('/:id/publish', requireForms('write'), async (req, res) => {
  try {
    const { isPublished } = req.body;
    if (typeof isPublished !== 'boolean') return res.status(400).json({ error: 'Invalid publication status' });
    
    const form = await Form.findOneAndUpdate(
      {_id:req.params.id,organizationId:res.locals.organizationId,'settings.isPublished':{$ne:isPublished}},
      {$set:{'settings.isPublished':isPublished},...(isPublished?{$push:{workspaceEvents:pending(event('forms',res.locals.organizationId,res.locals.actorId,req.params.id,'form.published'))}}:{})},
      { new: true, runValidators:true }
    );

    if (!form) {
      const existing=await Form.findOne({_id:req.params.id,organizationId:res.locals.organizationId,archived:{$ne:true}});
      if(existing)return res.json(existing);
      return res.status(404).json({error:'Form not found'});
    }
    res.json(form);
  } catch (error) {
    res.status(500).json({ error: 'Failed to update form status' });
  }
});

// Delete a form
router.delete('/:id', requireForms('write'), async (req, res) => {
  try {
    const form = await Form.findOneAndUpdate({_id:req.params.id,organizationId:res.locals.organizationId,archived:{$ne:true}},{$set:{archived:true,'settings.isPublished':false}},{new:true});
    if (!form) {
      return res.status(404).json({ error: 'Form not found' });
    }
    res.json({ message: 'Form deleted successfully' });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete form' });
  }
});

export default router;
