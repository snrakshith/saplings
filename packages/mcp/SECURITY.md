# Security boundary

Built-in tools are read-only or return previews. The host process has the privileges of the launching user; install only trusted package versions. HTTP binds to loopback and rejects browser origins, requires a bearer credential and limits request size. The SDK implements the MCP protocol; the host remains responsible for OAuth and tenant isolation. Do not expose the HTTP port externally. Do not pass credentials in tool arguments. Report issues through the repository security process.

Opt-in stdio scanning is limited to the project chosen by the launching user and uses the existing source scanner. Only use a trusted checkout; the scanner is not a filesystem sandbox against a malicious process modifying the tree concurrently. Tool arguments cannot select scan paths or network destinations. Returned findings omit source evidence and filenames. HTTP mode does not enable scanning.

Preview materialization is a separate explicit CLI action and not an MCP tool. It accepts only bounded relative portable paths and requires a new output directory. Generated content can be executable and must be reviewed before use. It never runs plan commands. Use a trusted parent directory without concurrent hostile filesystem changes.

Host-approved bundle quality checks are local-only and use a trusted build directory, bounded preflight and a fixed budget. Do not run on concurrently modified untrusted trees. Plugin callbacks are trusted code, not a sandbox; use the existing registry for permission checks. Organization templates are previews, not automatic writes.

The gateway authorization adapter verifies bearer tokens through the host's verifier and selects snapshots using verified identity. The host must implement correct tenant-to-snapshot mapping, configuration and publication of the optional OAuth resource metadata, TLS, rate limiting and operational controls. No external bind or production configuration is enabled by default.
