import type {WebsiteStatus} from '@saplings/types/delivery';
import {InputError} from '../input.js';
import {parseInventoryCursor} from '../delivery/runtime-inventory.js';
const statuses=new Set(['awaiting-approval','queued','running','ready','dead']);
export function websiteInventoryQuery(raw:unknown){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new InputError('Invalid website inventory query.');
 const q=raw as Record<string,unknown>;
 if(Object.keys(q).some(key=>!['cursor','status'].includes(key)))throw new InputError('Unknown website inventory filter.');
 if(q.status!==undefined&&(typeof q.status!=='string'||!statuses.has(q.status)))throw new InputError('Invalid website status.');
 return {status:q.status as WebsiteStatus|undefined,before:q.cursor===undefined?undefined:parseInventoryCursor(q.cursor)};
}
