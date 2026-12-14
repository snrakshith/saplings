import {Resolver} from 'node:dns/promises';
import {timingSafeEqual} from 'node:crypto';
import {HttpError} from '../../../app/errors.ts';
export type TxtLookup=(name:string)=>Promise<string[][]>;
export async function resolveDomainTxt(name:string):Promise<string[][]>{
 const resolver=new Resolver({timeout:1500,tries:1});
 try{return await resolver.resolveTxt(name);}catch{throw new HttpError(409,'domain_dns_unavailable');}
}
export async function verifyDomainTxt(challenge:{name:string;value:string},lookup:TxtLookup=resolveDomainTxt){
 if(!/^_saplings-verification\.[a-z0-9.-]{1,253}$/.test(challenge.name)||typeof challenge.value!=='string'||challenge.value.length>200)throw new HttpError(400,'invalid_domain_challenge');
 const records=await lookup(challenge.name);if(!Array.isArray(records)||records.length>100)throw new HttpError(409,'domain_dns_unavailable');
 const expected=Buffer.from(challenge.value);return records.some(parts=>Array.isArray(parts)&&parts.every(x=>typeof x==='string')&&parts.join('').length<=200&&Buffer.byteLength(parts.join(''))===expected.length&&timingSafeEqual(Buffer.from(parts.join('')),expected));
}
