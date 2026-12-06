import {Router} from 'express';
import {isEnvironment} from '../../environments.js';
import {InputError} from '../input.js';
import {currentOperator} from '../middleware/access.js';
import {environmentAllowed} from '../middleware/operator-policy.js';
import type {ConsoleStore} from '../store.js';
import type {runtimeInspectionHost} from '../runtime-inspection.js';
export function runtimeInspectionRoutes(store:ConsoleStore,host?:ReturnType<typeof runtimeInspectionHost>){
 const router=Router();
 router.get('/projects/:projectId/tenants/:tenantId/environments/:environment/runtime-inspection/:view',async(req,res)=>{
  const {projectId,tenantId,environment,view}=req.params,actor=currentOperator(res);
  if(!isEnvironment(environment)||!['kingsman','harbor'].includes(view)||actor.id.startsWith('emergency:')||!environmentAllowed(actor,environment))throw new InputError('Runtime inspection denied.',403);
  store.tenant(projectId,tenantId);
  const scope={projectId,tenantId,environment};
  if(!host?.configured(scope))return res.json({configured:false});
  res.json({configured:true,result:await host.read(scope,view as 'kingsman'|'harbor')});
 });
 return router;
}
