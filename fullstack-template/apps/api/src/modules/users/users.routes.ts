import {Router} from 'express';
import {loginSchema,registerSchema} from '@sapling/contracts';
import {validateBody} from '../../core/contracts/validate.js';
import {authRateLimit} from '../../infrastructure/security/rate-limit.js';
import {requireAuth,setSession,clearSession} from '../../infrastructure/security/session.js';
import {issueCsrf} from '../../infrastructure/security/csrf.js';
import {loginUser,registerUser} from './users.service.js';

export function createUsersRouter() {
  const router=Router();
  router.get('/csrf',issueCsrf);
  router.post('/register',authRateLimit,validateBody(registerSchema),async(req,res)=>{
    const user=await registerUser(req.body);await setSession(res,user);res.status(201).json({user});
  });
  router.post('/login',authRateLimit,validateBody(loginSchema),async(req,res)=>{
    const user=await loginUser(req.body);await setSession(res,user);res.json({user});
  });
  router.post('/logout',(_req,res)=>{clearSession(res);res.status(204).end();});
  router.get('/me',requireAuth,(req,res)=>res.json({user:req.principal}));
  return router;
}
