---
"@saplings/middleware": minor
---

Add API version, locale and commercial policy middleware; scoped public JSON caching with ETag and shared RedisCache integration, opt-in compression safety, bounded multipart and streamed quarantine/upload/download, audit intent/outcome, health/readiness, drain admission and bounded policy metrics. Existing single-file upload now verifies content and whole-body bounds; legacy public cache is isolated per factory; explicit stable namespace enables replication. No mandatory runtime dependencies.
