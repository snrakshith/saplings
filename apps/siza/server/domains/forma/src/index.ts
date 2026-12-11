import express from 'express';
import cors from 'cors';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import {listDeadMongo,replayDeadMongo,startMongoDrain} from '../../../src/workspace-events.cjs';
import Form from './models/Form';
import Response from './models/Response';
import {requireForms} from './workspace-auth';
import formRoutes from './routes/formRoutes';
import responseRoutes from './routes/responseRoutes';

dotenv.config();

const app = express();
if (process.env.SIZA_INTERNAL === '1') app.set('trust proxy', 'loopback');
const PORT = Number(process.env.PORT || 5000);

// Middleware
app.use(cors());
app.use(express.json());

// Routes
app.get('/api/workspace/outbox',requireForms('write'),async(_req,res)=>{if(res.locals.workspaceActor.role!=='admin')return res.status(403).json({error:'forbidden'});try{res.json([...(await listDeadMongo(Form,res.locals.organizationId)),...(await listDeadMongo(Response,res.locals.organizationId))].slice(0,100));}catch{return res.status(503).json({error:'outbox_unavailable'});}});
app.post('/api/workspace/outbox/:id/replay',requireForms('write'),async(req,res)=>{if(res.locals.workspaceActor.role!=='admin')return res.status(403).json({error:'forbidden'});if(!/^[a-f0-9-]{36}$/i.test(req.params.id))return res.status(400).json({error:'invalid_id'});try{const ok=await replayDeadMongo(Form,res.locals.organizationId,req.params.id)||await replayDeadMongo(Response,res.locals.organizationId,req.params.id);return res.status(ok?202:404).json({queued:ok});}catch{return res.status(503).json({error:'outbox_unavailable'});}});
app.use('/api/forms', formRoutes);
app.use('/api/responses', responseRoutes);

// Health check
app.get('/api/health', (req, res) => {
  res.set('Cache-Control','no-store').status(mongoose.connection.readyState===1?200:503).json({ok:mongoose.connection.readyState===1});
});

// Connect to MongoDB
mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/typeform-clone')
  .then(async () => {
    await Promise.all([Form.init(),Response.init()]);
    console.log('Connected to MongoDB');
    startMongoDrain(Form);startMongoDrain(Response);
    app.listen(PORT, process.env.HOST || '0.0.0.0', () => {
      console.log(`Server is running on port ${PORT}`);
    });
  })
  .catch((error) => {
    console.error('MongoDB connection error:', error);
  });
