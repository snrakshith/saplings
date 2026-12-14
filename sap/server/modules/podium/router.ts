import {Router} from 'express';
import {existingCategories} from '../../../shared/podium.ts';
export function podiumRouter(){
 const router=Router();
 router.get('/templates',(_req,res)=>res.json({items:existingCategories.map(id=>({id,sourceCopied:true,provisioningEnabled:false}))}));
 return router;
}
