import {rateLimit} from 'express-rate-limit';
export const globalRateLimit = rateLimit({windowMs:60_000,limit:180,standardHeaders:'draft-8',legacyHeaders:false});
export const authRateLimit = rateLimit({windowMs:15*60_000,limit:12,standardHeaders:'draft-8',legacyHeaders:false,message:{title:'Too many attempts',status:429}});
// For multiple API replicas, replace the in-memory store with a shared Redis store.
