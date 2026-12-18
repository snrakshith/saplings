import {requestContext,noStore} from '../generated/middleware/dist/index.js';
import './env.js';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import {ZodError} from 'zod';
import {controlPlane} from './control-plane.js';
import {identity} from './identity.js';
import {documentRoutes} from './documents.js';
import {audit as auditRoutes} from './audit.js';
import {gateway} from './gateway.js';

export function createApp(){
  const app=express();
  app.disable('x-powered-by');
  app.use(requestContext());
  app.use('/v1',noStore());
  app.use(helmet());
  const cloudCors=cors({origin:process.env.CONSOLE_ORIGIN||'http://localhost:5173'});
  const serviceCors=cors({origin:process.env.CORS_ORIGIN?.split(',')??false});
  app.get('/health',cloudCors,(_req,res)=>res.json({ok:true,status:'ok'}));
  const services=express.Router();
  const json=express.json({limit:'256kb'});
  services.use('/v1/identity',serviceCors,json,identity);
  services.use('/v1/documents',serviceCors,json,documentRoutes);
  // /v1/audit remains the infrastructure audit endpoint. Only service subroutes use JWT/API-key auth.
  services.use('/v1/audit',(req,res,next)=>{
    if(req.path==='/'||req.path==='')return next();
    serviceCors(req,res,(err)=>{if(err)return next(err);json(req,res,(parseErr)=>{if(parseErr)return next(parseErr);auditRoutes(req,res,next);});});
  });
  services.use('/v1/gateway',serviceCors,json,gateway);
  services.use((err:unknown,_req:express.Request,res:express.Response,_next:express.NextFunction)=>{
    if(err instanceof ZodError)return res.status(400).json({error:'validation_failed',details:err.flatten()});
    console.error(err);res.status(500).json({error:'internal_error'});
  });
  app.use(services);
  app.use('/v1',cloudCors,json,controlPlane);
  return app;
}
