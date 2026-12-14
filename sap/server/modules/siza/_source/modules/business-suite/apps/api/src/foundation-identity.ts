import jwt from 'jsonwebtoken';
import {z} from 'zod';
import {actorClaims} from './foundation-policy.js';
export type Identity={sub:string;org?:string;memberships?:string[]};
export type IdentityVerifier=(token:string)=>Promise<Identity>;
const remoteClaims=z.object({active:z.literal(true),sub:z.string().uuid(),iss:z.string(),aud:z.union([z.string(),z.array(z.string())]),exp:z.number().int(),client_id:z.string(),token_type:z.literal('Bearer'),organization_memberships:z.array(z.object({id:z.string().uuid()})).max(50)});
export function makeIdentityVerifier(env:NodeJS.ProcessEnv=process.env,request:typeof fetch=fetch):IdentityVerifier{
 const issuer=env.SIZA_IDENTITY_ISSUER,audience=env.SIZA_IDENTITY_AUDIENCE;
 if(!issuer||!audience)throw Error('Siza identity issuer and audience required');
 const endpoint=env.SIZA_IDENTITY_INTROSPECTION_URL;
 if(endpoint){
  const url=new URL(endpoint),client=env.SIZA_IDENTITY_CLIENT_ID,secret=env.SIZA_IDENTITY_CLIENT_SECRET;
  if(url.username||url.password||url.hash||!client||!secret||url.protocol!=='https:'&&!(env.NODE_ENV!=='production'&&url.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(url.hostname)))throw Error('Invalid introspection configuration');
  return async token=>{
   if(token.length>16384)throw Error('invalid token');
   const auth=Buffer.from(encodeURIComponent(client)+':'+encodeURIComponent(secret)).toString('base64');
   const response=await request(url,{method:'POST',headers:{authorization:'Basic '+auth,'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({token,token_type_hint:'access_token'}),signal:AbortSignal.timeout(4000),redirect:'error'});
   if(!response.ok)throw Error('identity provider rejected request');
   const claims=remoteClaims.parse(await response.json());
   const aud=Array.isArray(claims.aud)?claims.aud:[claims.aud];
   if(claims.iss!==issuer||claims.client_id!==audience||aud.length!==1||aud[0]!==audience||claims.exp<=Date.now()/1000)throw Error('invalid token claims');
   return {sub:claims.sub,memberships:claims.organization_memberships.map(m=>m.id)};
  };
 }
 const secret=env.JWT_SECRET;
 if(env.NODE_ENV==='production'||env.SIZA_ALLOW_LOCAL_IDENTITY!=='1'||!secret||secret.length<32)throw Error('Configure Kingsman introspection; local HS256 is explicitly development-only');
 return async token=>actorClaims.parse(jwt.verify(token,secret,{algorithms:['HS256'],issuer,audience}));
}
