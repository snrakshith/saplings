# Harbor native gateway migration (C04)

Single React shell, one Express server, MongoDB. Original 110 source records remain unmodified. Native code adapts original route/consumer/key models, policy services and admin workflows. No standalone Harbor server or Redis dependency.

## Start and configure

Start SAP as documented in the main README; create a Harbor project as tenant owner/admin, copy its ID. Server operators configure an explicit JSON array in SAP_HARBOR_UPSTREAMS, e.g. [{"tenantId":"local","projectId":"<created project ID>","id":"api","origin":"https://api.example.com","basePath":"/","healthPath":"/health"}]. Restart SAP after changing server bindings. No arbitrary origin can be registered via UI. HTTPS public IPv4 DNS results only, pinned at request time with original TLS server name; credentials and redirects are not forwarded. Private service networking requires a separate reviewed deployment adapter. The local HTTP fixture constructor is not configurable through environment or HTTP.

Optional SAP_HARBOR_GEO_MAP is a server-maintained array of {"country":"IN","cidrs":["<verified IP range>"]}. Unknown/ambiguous mapping fails closed if a geo policy is applied. No forwarded header is trusted. Geo provider dataset and proxy trust configuration are separate production gates.

## Administration and ingress

Administration: /api/harbor/projects, /api/harbor/projects/:id, /api/harbor/projects/:id/:action (owner/admin). Actions route-save, consumer-save, rule-save, key-issue, key-rotate, key-revoke, remove, health. Use expectedRevision for updates, 0 for creation. Logs at /projects/:id/logs. Public consumer ingress /api/gateway/harbor/:tenantId/:projectId/<literal path>, with longest segment-prefix route matching.

API keys are random 256-bit opaque tokens shown once, hash only stored. Basic username is consumer ID and password generated API key. Ed25519 JWT claims iss=harbor:<tenantId>:<projectId>, sub=consumer ID, aud=route ID, iat/exp (max one hour), typ JWT and alg EdDSA; no default secrets. Session mode resolves existing SAP tenant session and a linked consumer. Explicit public routes use auth none. Consumer and key route scope mandatory.

Order: IP/geo/bot checks, consumer authentication, atomic route/key quotas, termination, safe request transform, load balancing, pinned transport, response transform and metadata logging. Block/deny stops forwarding. Health check endpoint probes configured health path. Unhealthy targets excluded; explicit health refresh recovers them. Logs omit bodies, credentials, query and headers, expire after seven days. Metrics are persisted 24-hour status counts and average duration.

## Qualification

npm run typecheck; npm test; npm run build; npm run test:mongo (replica set); npm run test:browser. harbor-rules.test.mjs covers source-derived rules and safe path/target guards. harbor-gateway.test.mjs performs real loopback HTTP with actual Mongo, route/consumer/key CRUD, credential modes, denial before forwarding, transformations, health, metrics, rotation/revocation and tenant isolation. harbor.spec.ts exercises the administration UI.

## Deliberate security differences and remaining production gates

Original arbitrary regex/JSONPath, arbitrary redirect destinations, unrestricted host forwarding, hardcoded auth and fail-open middleware are not preserved. Supported transformations use bounded literal paths, safe headers and field operations. Bot challenge is a 429 denial, not CAPTCHA integration. JSON object request bodies, JSON/text/binary response only, no streaming/WebSockets, redirects from upstream, or arbitrary encoded paths. Rate counters are distributed in Mongo; in-flight balancing is per process. Explicit health refresh and observed request health, not an unattended provider monitoring service. Production DNS/geo data, TLS upstream certificate validation against actual services, load and resilience drills, and external deployment remain qualification gates. No production credentials or infrastructure modified.
