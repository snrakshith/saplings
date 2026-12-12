import type {RuntimeOperation,RuntimePlan} from '../../shared/runtime-operations.js';
import type {WebsiteRelease,WebsiteInventory} from '../../shared/website-delivery.js';
/** API projection only. Keep original validated configuration on the trusted worker side. */
export function publicRuntimePlan(plan:RuntimePlan):RuntimePlan {
 const {signingRef: _signing,encryptionRef: _encryption,...spec}=plan.spec;
 return {...plan,spec};
}
export function publicRuntimeOperation(operation:RuntimeOperation):RuntimeOperation{
 return {...operation,plan:publicRuntimePlan(operation.plan)};
}
export function publicWebsiteRelease(release:WebsiteRelease):WebsiteRelease{
 return {...release,plan:{...release.plan,variables:{},secrets:{}},artifactPrefix:null};
}
export function publicWebsiteInventory(inventory:WebsiteInventory):WebsiteInventory{
 return {...inventory,releases:inventory.releases.map(publicWebsiteRelease)};
}
