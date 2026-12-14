import {declaredResourceDiff} from './deployment-diff.ts';
import {HttpError} from '../../../app/errors.ts';
import {jsonObject} from '../../../../shared/validation.ts';
export function driftPreview(input:unknown){
 if(!jsonObject(input)||!jsonObject(input.desired)||!(input.observed===null||jsonObject(input.observed)))throw new HttpError(400,'invalid_drift_input');
 const desired=input.desired,metadata=desired.metadata;
 const valid=(v:unknown):v is string=>typeof v==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9.-]{0,119}$/.test(v);
 if(!valid(desired.kind)||!jsonObject(metadata)||!valid(metadata.name)||!valid(metadata.namespace))throw new HttpError(400,'invalid_drift_input');
 try{return {mode:'fixture-only',providerVerified:false,...declaredResourceDiff({kind:desired.kind,metadata:{name:metadata.name,namespace:metadata.namespace,labels:metadata.labels,annotations:metadata.annotations},spec:desired.spec},input.observed)};}
 catch{throw new HttpError(400,'invalid_drift_input');}
}
