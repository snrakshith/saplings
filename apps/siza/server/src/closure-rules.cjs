// Shared deterministic helpers. Domain authorization and tenant checks remain at the API boundary.
function mergeGrants(direct,teams){
 const result=Object.create(null);
 for(const grants of [direct,...teams]){
  if(!grants||typeof grants!=='object'||Array.isArray(grants))throw Error('invalid_grants');
  for(const [key,value] of Object.entries(grants)){
   if(['__proto__','prototype','constructor'].includes(key)||!['read','write'].includes(value))throw Error('invalid_grant');
   if(result[key]!=='write')result[key]=value;
  }
 }
 return {...result};
}
function normalizeTags(tags){
 if(!Array.isArray(tags)||tags.length>20)throw Error('invalid_tags');
 return [...new Set(tags.map(tag=>{if(typeof tag!=='string')throw Error('invalid_tag');const value=tag.trim().toLowerCase();if(!/^[a-z0-9][a-z0-9 _-]{0,39}$/.test(value))throw Error('invalid_tag');return value;}))].sort();
}
function retryDelay(attempt){if(!Number.isInteger(attempt)||attempt<1||attempt>8)throw Error('invalid_attempt');return Math.min(300000,1000*2**attempt);}
module.exports={mergeGrants,normalizeTags,retryDelay};
