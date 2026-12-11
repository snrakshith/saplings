import {createHash} from 'node:crypto';
export function integrationFingerprint(value){
 const normalize=v=>Array.isArray(v)?v.map(normalize):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,normalize(v[k])])):v;
 return createHash('sha256').update(JSON.stringify(normalize(value))).digest('hex');
}
export function sameSourceScope(value,org){return !!value&&typeof org==='string'&&org.length>0&&value.organizationId===org;}
export function replayReceipt(receipt,digest){
 if(!receipt)return undefined;
 if(receipt.fingerprint!==digest)throw Object.assign(Error('source_already_processed_with_different_input'),{status:409});
 return {...receipt.result,replayed:true};
}
