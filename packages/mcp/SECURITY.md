# Security boundary

Built-in tools are read-only or return previews. The host process has the privileges of the launching user; install only trusted package versions. HTTP binds to loopback and rejects browser origins, requires a bearer credential and limits request size. No OAuth or shared tenant isolation is claimed. Do not expose the HTTP port externally. Do not pass credentials in tool arguments. Report issues through the repository security process.

Opt-in stdio scanning is limited to the project chosen by the launching user and uses the existing source scanner. Only use a trusted checkout; the scanner is not a filesystem sandbox against a malicious process modifying the tree concurrently. Tool arguments cannot select scan paths or network destinations. Returned findings omit source evidence and filenames. HTTP mode does not enable scanning.
