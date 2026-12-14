import {z} from 'zod';
const refs={
 contentId:{domain:'cms',base:'http://127.0.0.1:5106/api/workspace/references/',parse:z.string().uuid()},
 formId:{domain:'forms',base:'http://127.0.0.1:5102/api/forms/references/',parse:z.string().regex(/^[a-f0-9]{24}$/i)},
 lmsCourseId:{domain:'lms',base:'http://127.0.0.1:5103/api/courses/references/',parse:z.string().regex(/^[a-f0-9]{24}$/i)}
} as const;
export async function verifyExternalReferences(data:Record<string,unknown>,organizationId:string,authorization:string|undefined,request:typeof fetch=fetch){
 for(const [key,ref] of Object.entries(refs)){
  const value=data[key];if(value===undefined||value===null||value==='')continue;
  const id=ref.parse.parse(value);
  if(!authorization?.startsWith('Bearer '))throw Error('Reference authorization required');
  const result=await request(ref.base+encodeURIComponent(id),{headers:{authorization},signal:AbortSignal.timeout(3000),redirect:'error'});
  if(!result.ok)throw Error('Reference unavailable');
  const actual=await result.json();
  if(actual.id!==id||actual.organizationId!==organizationId)throw Error('Invalid reference scope');
 }
}
