---
"@saplings/middleware": minor
"@saplings/sdk": patch
---

Add verified request identity and tenant/resource guards, request context, gateway raw-body binding, trusted ingress, bounded parsing, typed validation, browser security policies and HTTP method/media negotiation. Connect SDK verified identity to the middleware ledger. Validation errors retain their 422 envelope but intentionally redact arbitrary schema issue messages and field paths unless explicitly allowlisted.
