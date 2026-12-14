// Adapted from the original Podium fixture OTA cohort algorithm.
import {createHash} from 'node:crypto';
export function otaCandidateSelected(bindingKey:string,device:string|undefined,percent:number){
 if(percent===100)return true;
 if(percent<=0||!device||!/^[a-zA-Z0-9_-]{16,128}$/.test(device))return false;
 return createHash('sha256').update(JSON.stringify([bindingKey,device])).digest().readUInt32BE(0)%10000<percent*100;
}
