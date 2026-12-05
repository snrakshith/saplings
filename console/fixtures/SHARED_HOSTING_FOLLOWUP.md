# Shared-hosting partial and enhancement follow-up

Scope: IDP-05-009 and IDP-05-029. No CI or workflow changes.

- Preflight host configuration before telemetry/database initialization: exact HTTPS origin, trusted loopback proxy peers, durable session key, distinct predecessor keys, explicit operator token and enterprise/browser identity prerequisites. Invalid JSON does not escape into error messages. Identity provider settings themselves are validated by the existing authentication constructors before the listener starts. Public bind remains prohibited.
- Track admitted requests until both response completion/disconnect and all tracked handler promises settle. Every identified async route/middleware (28 handler sites including the service forwarder) is wrapped explicitly. Middleware avoids invoking its next continuation after the response is destroyed. Stop admission and background timer ticks on shutdown; wait for tracked work before closing database/provider resources; fail nonzero after a 45-second hard deadline rather than closing an in-use resource. This does not promise cancellation or atomicity of external provider work.

## Evidence

Node v22.16.0: 5/5 local tests passed with real Node HTTP clients/servers for disconnect, connected completion, failure release, drain and admission fencing; additional exact HTTPS opt-in and key validation tests. Implementation blob 9d5845a6fecb52fce01b75e102e42d50ab65db7f matches the GitHub source; the local test used an adjacent import path. Reproduce:

```sh
node --experimental-strip-types --test console/fixtures/hosting-followup.test.mjs
```

IDP-05-009 closed on narrow local acceptance. IDP-05-029 verification pending: full Express application, independent provider timeout behavior, readiness HTTP and signal-driven process shutdown have not been executed. All other partial/enhancement rows remain unchanged. No production or live-provider certification.
