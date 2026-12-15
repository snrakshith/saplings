# Helmet

Upstream helmetjs/helmet@53ad221cd2c9e888b44ce5bc550c3b208fa02bed; complete middleware TypeScript library source, compiled locally.

- LICENSE (27bd9478b24b763ad5103c097be02ab168b5441e)
- index.ts (3f9c0812c4e37b545d911f56eaae97c07ff3ef0f)
- middlewares/content-security-policy/index.ts (73b9fd9985605e7843932675b99216426b2a9dd3)
- middlewares/content-security-policy/util.ts (2152f716e9bcfdc9cd4c03bd409c09a847d16e71)
- middlewares/cross-origin-embedder-policy/index.ts (30f9d803ed81b9731cdda943f61b2f5536510069)
- middlewares/cross-origin-opener-policy/index.ts (382d5ae9e3681a7fbdfa4f514400336e4ce3740b)
- middlewares/cross-origin-resource-policy/index.ts (d03ab59789c7849564a70a82364abf2f0d6217b2)
- middlewares/origin-agent-cluster/index.ts (c89dcb7f9928ba62b48255e68700860e18a6effe)
- middlewares/referrer-policy/index.ts (a6a47d26c2f9c5e6f5485d28c9716100df17de05)
- middlewares/strict-transport-security/index.ts (e28fcd84c65a23be6b28e2654b3d5d043f594b90)
- middlewares/x-content-type-options/index.ts (ddbb149b1e388d588c896c6cec14d377c4de664c)
- middlewares/x-dns-prefetch-control/index.ts (0a3f8bdc3cb8b4cf95f34e715b5f117b6b93db07)
- middlewares/x-download-options/index.ts (432e641f794956303074e1a021a6786800b040b0)
- middlewares/x-frame-options/index.ts (fbaf9fdb618a415ef6772000dbfeb251ebb6b036)
- middlewares/x-permitted-cross-domain-policies/index.ts (62f37b6579a9da0e54535bae5008421707b8fbbe)
- middlewares/x-powered-by/index.ts (33e80da787cc7f364dafec65c7d155f2d8efc60c)
- middlewares/x-xss-protection/index.ts (f9b82d29d875c9644a96ed313be6b301c4536165)

Local adaptation: content-security-policy/index.ts uses explicit `./util.js` import for NodeNext ESM resolution. No header logic changed.
