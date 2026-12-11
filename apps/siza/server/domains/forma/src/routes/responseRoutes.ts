import rateLimit from 'express-rate-limit';
import express from 'express';
import Response, { IResponse } from '../models/Response';
import Form from '../models/Form';
import {event,pending} from '../../../../src/workspace-events.cjs';
import {requireForms,ownsForm} from '../workspace-auth';

const router = express.Router();
router.use(rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: 'draft-7', legacyHeaders: false }));


// Submit a response to a form
router.post('/', async (req, res) => {
  try {
    const { formId, answers, userEmail } = req.body;
    if (typeof formId !== 'string' || (userEmail !== undefined && typeof userEmail !== 'string')) return res.status(400).json({ error: 'Invalid response details' });

    // Check if form exists and is published
    const form = await Form.findOne({_id:formId,'settings.isPublished':true,organizationId:{$type:'string'},archived:{$ne:true}});
    if (!form) {
      return res.status(404).json({ error: 'Form not found' });
    }

    if (!form.settings.isPublished) {
      return res.status(400).json({ error: 'Form is not published' });
    }

    // Check if multiple responses are allowed
    if (!form.settings.allowMultipleResponses) {
      const existingResponse = await Response.findOne({ formId, organizationId:form.organizationId, userEmail });
      if (existingResponse) {
        return res.status(400).json({ error: 'Multiple responses not allowed for this form' });
      }
    }

    const response = new Response({
      formId,
      organizationId:form.organizationId,
      answers,
      workspaceEvents:[pending(event('forms',form.organizationId,form.ownerId,form._id,'response.submitted'))],
      userEmail: form.settings.collectEmail ? userEmail : undefined
    });

    await response.save();
    res.status(201).json({_id:response._id,formId:response.formId,answers:response.answers,submittedAt:response.submittedAt,userEmail:response.userEmail});
  } catch (error) {
    res.status(500).json({ error: 'Failed to submit response' });
  }
});

// Get responses for a specific form
router.get('/form/:formId', requireForms('read'), async (req, res) => {
  try {
    if(!await ownsForm(req.params.formId,res.locals.organizationId))return res.status(404).json({error:'Form not found'});
    const responses = await Response.find({ formId: req.params.formId,organizationId:res.locals.organizationId }).sort({ submittedAt: -1 });
    res.json(responses);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch responses' });
  }
});

// Get a specific response
router.get('/:id', requireForms('read'), async (req, res) => {
  try {
    const response = await Response.findOne({_id:req.params.id,organizationId:res.locals.organizationId});
    if (!response || !await ownsForm(response.formId,res.locals.organizationId)) {
      return res.status(404).json({ error: 'Response not found' });
    }
    res.json(response);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch response' });
  }
});

// Get response statistics for a form
router.get('/stats/:formId', requireForms('read'), async (req, res) => {
  try {
    if(!await ownsForm(req.params.formId,res.locals.organizationId))return res.status(404).json({error:'Form not found'});
    const totalResponses = await Response.countDocuments({ formId: req.params.formId,organizationId:res.locals.organizationId });
    const uniqueEmails = await Response.distinct('userEmail', { formId: req.params.formId,organizationId:res.locals.organizationId });
    
    res.json({
      totalResponses,
      uniqueResponses: uniqueEmails.length
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch response statistics' });
  }
});

export default router;
