import type {MobileProjectProfileInput,MobileProjectProfile,RuntimePlan} from '../../../../shared/podium/delivery/index.ts';
import {mobileFrameworks} from '../../../../shared/podium/delivery/index.ts';
import {InputError,object} from './input.ts';
const id=/^[a-z][a-z0-9-]{0,39}$/;
const repo=/^[a-zA-Z0-9][a-zA-Z0-9-]{0,38}\/[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,99}$/;
const android=/^(?=.{3,150}$)[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+$/;
const ios=/^(?=.{3,150}$)[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/;
export function mobileProfileInput(raw:unknown):MobileProjectProfileInput{
 const r=object(raw),allowed=['id','name','repository','framework','androidApplicationId','iosBundleId'];
 if(Object.keys(r).some(k=>!allowed.includes(k))||typeof r.id!=='string'||!id.test(r.id)||typeof r.name!=='string'||!r.name.trim()||r.name.length>100||/[\x00-\x1f\x7f]/.test(r.name)||
 typeof r.repository!=='string'||!repo.test(r.repository)||typeof r.framework!=='string'||!mobileFrameworks.includes(r.framework as MobileProjectProfileInput['framework']))throw new InputError('Invalid mobile project profile.');
 const result:MobileProjectProfileInput={id:r.id,name:r.name.trim(),repository:r.repository.toLowerCase(),framework:r.framework as MobileProjectProfileInput['framework']};
 if(r.androidApplicationId!==undefined){if(typeof r.androidApplicationId!=='string'||!android.test(r.androidApplicationId))throw new InputError('Invalid Android application ID.');result.androidApplicationId=r.androidApplicationId;}
 if(r.iosBundleId!==undefined){if(typeof r.iosBundleId!=='string'||!ios.test(r.iosBundleId))throw new InputError('Invalid iOS bundle ID.');result.iosBundleId=r.iosBundleId;}
 return result;
}
export function decodeMobileProfile(raw:Record<string,unknown>):MobileProjectProfile{
 const profile=mobileProfileInput(typeof raw.profile==='string'?JSON.parse(raw.profile):raw.profile);
 const createdAt=Number(raw.created_at);
 if(!Number.isSafeInteger(createdAt)||createdAt<0||typeof raw.created_by!=='string'||!raw.created_by||raw.created_by.length>200)throw new InputError('Invalid stored profile.',500);
 return {...profile,createdAt,createdBy:raw.created_by};
}
export function sameMobileProfile(existing:MobileProjectProfile,input:MobileProjectProfileInput){
 const {createdAt:_at,createdBy:_by,...profile}=existing;return JSON.stringify(profile)===JSON.stringify(input);
}
export function requireMobileProfile(plan:RuntimePlan,profile:MobileProjectProfile|null){
 if(plan.kind!=='mobile'||plan.spec.profileId===undefined)return;
 if(!profile||profile.id!==plan.spec.profileId||plan.name!==profile.id||plan.spec.repository!==profile.repository||plan.spec.framework!==profile.framework||
 plan.spec.androidApplicationId!==profile.androidApplicationId||plan.spec.iosBundleId!==profile.iosBundleId)throw new InputError('Release does not match its scoped mobile project profile.',409);
}
