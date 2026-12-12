const {createHmac,timingSafeEqual}=require('node:crypto');
function signature(key,body){return createHmac('sha256',key).update('siza-cms-approval-v1\n'+JSON.stringify(body)).digest('hex');}
function verifyApprovalCheck(key,body,sig,now=Date.now()){
 if(typeof key!=='string'||key.length<32||typeof sig!=='string'||!/^[a-f0-9]{64}$/.test(sig)||!body||!Number.isSafeInteger(body.timestamp)||Math.abs(now-body.timestamp)>30000)return false;
 return timingSafeEqual(Buffer.from(signature(key,body),'hex'),Buffer.from(sig,'hex'));
}
async function checkLocalApproval(organizationId,actorId,key,request=fetch){
 if(typeof key!=='string'||key.length<32)throw Error('approval_check_key_missing');
 const body={organizationId,actorId,timestamp:Date.now()};
 const res=await request('http://127.0.0.1:5108/internal/cms-approval',{method:'POST',headers:{'content-type':'application/json','x-siza-approval-signature':signature(key,body)},body:JSON.stringify(body),signal:AbortSignal.timeout(3000),redirect:'error'});
 if(res.status===403)return false;
 if(!res.ok)throw Error('approval_authority_unavailable');
 const value=await res.json();if(value?.allowed!==true)throw Error('invalid_approval_response');return true;
}
module.exports={signature,verifyApprovalCheck,checkLocalApproval};
