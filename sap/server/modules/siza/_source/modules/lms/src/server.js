import rateLimit from 'express-rate-limit';
import express from 'express';
import mongoose from 'mongoose';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import dotenv from 'dotenv';

import { connectDB } from './config/db.js';
import learningRoutes from './routes/learning.routes.js';
import {Course} from './models/course.model.js';
import {Cohort,QuestionBank,Attendance} from './models/learning-ops.model.js';
import {Learning} from './models/learning.model.js';
import {listDeadMongo,replayDeadMongo,startMongoDrain} from '../../../src/workspace-events.cjs';
import courseRoutes from './routes/course.routes.js';
import authRoutes from './routes/auth.routes.js';
import { errorHandler, notFoundHandler } from './middleware/error.middleware.js';
import { workspaceAuth } from './middleware/workspace-auth.js';
import { attachUser } from './middleware/auth.middleware.js';

dotenv.config();

const app = express();
app.use(rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: 'draft-7', legacyHeaders: false }));

if (process.env.SIZA_INTERNAL === '1') app.set('trust proxy', 'loopback');
// const CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:5173';
const CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:5173';

app.use(cors({
  origin: CLIENT_URL,
  credentials: true,
  allowedHeaders: ['Content-Type', 'Authorization', 'x-user-role', 'X-Requested-With', 'X-CSRF-Token'],
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
}));
app.use((req, res, next) => {
  if (req.method === 'OPTIONS') {
    res.set({
      'Access-Control-Allow-Origin': CLIENT_URL,
      'Access-Control-Allow-Credentials': 'true',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-user-role, X-Requested-With, X-CSRF-Token',
      'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
    });
    return res.sendStatus(204);
  }
  return next();
});
app.use(express.json());
app.use(cookieParser());
// SameSite, host-only cookie plus a random header token: browsers cannot
// read the token from another origin or send the custom header without CORS.
app.get('/api/auth/csrf', (req, res) => {
  const csrfToken = randomBytes(32).toString('hex');
  res.cookie('lmsCsrfToken', csrfToken, {
    httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production',
    maxAge: 60 * 60 * 1000, path: '/',
  });
  res.set('Cache-Control', 'no-store').json({ csrfToken });
});
function equalCsrfTokens(cookieToken, supplied) {
  return typeof cookieToken === 'string' && typeof supplied === 'string' &&
    /^[a-f0-9]{64}$/.test(cookieToken) && /^[a-f0-9]{64}$/.test(supplied) &&
    timingSafeEqual(Buffer.from(cookieToken), Buffer.from(supplied));
}
app.use((req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (!equalCsrfTokens(req.cookies.lmsCsrfToken, req.get('X-CSRF-Token'))) {
    return res.status(403).json({ message: 'Invalid CSRF token' });
  }
  return next();
});
app.use(attachUser);

app.get('/api/workspace/outbox',workspaceAuth,async(req,res,next)=>{if(req.workspaceActor.role!=='admin')return res.status(403).json({message:'Forbidden'});try{res.json([...(await listDeadMongo(Course,req.workspaceActor.org)),...(await listDeadMongo(Learning,req.workspaceActor.org))].slice(0,100));}catch(e){next(e);}});
app.post('/api/workspace/outbox/:id/replay',workspaceAuth,async(req,res,next)=>{if(req.workspaceActor.role!=='admin')return res.status(403).json({message:'Forbidden'});if(!/^[a-f0-9-]{36}$/i.test(req.params.id))return res.status(400).json({message:'Invalid ID'});try{const ok=await replayDeadMongo(Course,req.workspaceActor.org,req.params.id)||await replayDeadMongo(Learning,req.workspaceActor.org,req.params.id);res.status(ok?202:404).json({queued:ok});}catch(e){next(e);}});
app.get('/api/workspace/me',workspaceAuth,(req,res)=>res.json({user:req.user}));
// Legacy local account routes are not a workspace authorization source.
app.use('/api/auth', authRoutes);
app.use('/api/courses', workspaceAuth, learningRoutes);
app.use('/api/courses', courseRoutes);

app.get('/health',(_req,res)=>res.set('Cache-Control','no-store').status(mongoose.connection.readyState===1?200:503).json({ok:mongoose.connection.readyState===1}));
app.get('/', (_req, res) => {
  res.json({ message: 'LMS API is running' });
});

app.use(notFoundHandler);
app.use(errorHandler);

const PORT = Number(process.env.PORT || 5000);

const startServer = async () => {
  try {
    await connectDB();
    await Promise.all([Course.init(),Learning.init(),Cohort.init(),QuestionBank.init(),Attendance.init()]);
    startMongoDrain(Course);startMongoDrain(Learning);
    app.listen(PORT, process.env.HOST || '0.0.0.0', () => {
      console.log(`Server listening on port ${PORT}`);
    });
  } catch (error) {
    console.error('Failed to start server', error);
    process.exit(1);
  }
};

startServer();
