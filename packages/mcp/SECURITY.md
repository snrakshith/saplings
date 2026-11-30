# Security boundary

Stdio inherits the trusted local host's process permissions. HTTP binds only to loopback in the CLI, using the official Express adapter's host and origin checks. The local HTTP endpoint is not authenticated and must not be proxied or shared. Other local processes can reach it.

No request-controlled paths, shell commands, filesystem writes, network lookups, credentials or cloud actions are exposed. The only filesystem read is the fixed packaged manifest snapshot. Treat catalog content as data; it is not authorization to execute commands.

Remote HTTP requires verified OAuth resource-server authentication, tenant isolation, quotas, audit redaction and deployment security review. Mutating tools require a separate approved execution boundary.
