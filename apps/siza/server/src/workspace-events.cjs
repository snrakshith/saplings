const {randomUUID,createHmac}=require('node:crypto');
function event(source,organizationId,actorId,resourceId,type){
 return {id:randomUUID(),source,organizationId,actorId,resourceId:String(resourceId),type,version:1};
}
async function deliver(e,request=fetch){
 const key=process.env['SIZA_EVENT_KEY_'+(e.source==='forms'?'FORMA':e.source.toUpperCase())];
 if(!key||key.length<32)throw Error('workspace event secret unavailable');
 const body=JSON.stringify({id:e.id,source:e.source,organizationId:e.organizationId,actorId:e.actorId,resourceId:e.resourceId,type:e.type,version:1});
 const signature=createHmac('sha256',key).update(body).digest('hex');
 const response=await request('http://127.0.0.1:5108/internal/workspace-events',{method:'POST',headers:{'content-type':'application/json','x-siza-event-signature':signature},body,signal:AbortSignal.timeout(3000),redirect:'error'});
 if(response.status!==202)throw Error('workspace event not acknowledged');
}
function startDrain(read,ack,failed){
 let active=false;
 const timer=setInterval(async()=>{
  if(active)return;active=true;
  try{
   for(const e of await read()){
    try{await deliver(e);await ack(e);}catch{await failed(e);}
   }
  }catch{console.error('Siza source event drain unavailable');}finally{active=false;}
 },5000);timer.unref();return ()=>clearInterval(timer);
}
function startMongoDrain(Model){
 return startDrain(async()=>{
  const docs=await Model.find({workspaceEvents:{$elemMatch:{availableAt:{$lte:new Date()},attempts:{$lt:8}}}}).select('+workspaceEvents').limit(10).lean();
  return docs.flatMap(d=>(d.workspaceEvents??[]).filter(e=>new Date(e.availableAt)<=new Date()&&(e.attempts??0)<8).map(e=>({...e,documentId:d._id}))).slice(0,25);
 },e=>Model.updateOne({_id:e.documentId},{$pull:{workspaceEvents:{id:e.id}}}),e=>Model.updateOne({_id:e.documentId,workspaceEvents:{$elemMatch:{id:e.id,attempts:e.attempts??0}}},{$inc:{'workspaceEvents.$.attempts':1},$set:{'workspaceEvents.$.availableAt':new Date(Date.now()+Math.min(300000,1000*2**((e.attempts??0)+1)))}}));
}
function pending(e){return {...e,attempts:0,availableAt:new Date()};}
exports.event=event;exports.deliver=deliver;exports.startDrain=startDrain;exports.startMongoDrain=startMongoDrain;exports.pending=pending;

async function listDeadMongo(Model,organizationId){
 const rows=await Model.find({organizationId,workspaceEvents:{$elemMatch:{attempts:{$gte:8}}}}).select('+workspaceEvents').limit(25).lean();
 return rows.flatMap(row=>(row.workspaceEvents??[]).filter(e=>e.attempts>=8&&e.organizationId===organizationId).map(e=>({id:e.id,source:e.source,type:e.type,resourceId:e.resourceId,attempts:e.attempts}))).slice(0,100);
}
async function replayDeadMongo(Model,organizationId,id){
 const result=await Model.updateOne({organizationId,workspaceEvents:{$elemMatch:{id,organizationId,attempts:{$gte:8}}}},{$set:{'workspaceEvents.$.attempts':0,'workspaceEvents.$.availableAt':new Date()}});
 return result.modifiedCount===1;
}
exports.listDeadMongo=listDeadMongo;exports.replayDeadMongo=replayDeadMongo;
