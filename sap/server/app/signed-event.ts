import {createHmac,timingSafeEqual} from 'node:crypto';
/** Shared raw-body signature verification for local, operator-owned event ingress. */
export function verifySignedEvent(body:string,timestamp:number,signature:string,key:string,now=Date.now()):boolean{
 if(!Number.isSafeInteger(timestamp)||timestamp<0||!Number.isFinite(now)||Math.abs(now-timestamp)>300000||! /^[a-f0-9]{64}$/.test(signature)||key.length<32||body.length>16000)return false;
 return timingSafeEqual(Buffer.from(signature,'hex'),createHmac('sha256',key).update(timestamp+'.'+body).digest());
}
