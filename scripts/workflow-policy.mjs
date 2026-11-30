/** Lexical guard for the repository's conventional block-style workflows.
 * This is a policy regression check, not a full YAML or shell security analyzer.
 */
export function checkWorkflowSource(source, file) {
  const errors = [];
  for (const [index, line] of source.split('\n').entries()) {
    if (/^\s*#/.test(line)) continue;
    const uses = line.match(/^\s*-?\s*uses:\s*(.*?)\s*(?:\s+#.*)?$/)?.[1];
    if (uses !== undefined) {
      const ref = uses.replace(/^(['"])(.*)\1$/, '$2');
      if (!ref.startsWith('./') && !/^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/.test(ref))
        errors.push(`${file}:${index + 1}: action must use a full commit SHA: ${ref}`);
    }
    const command = line.match(/^\s*(?:-\s*run:\s*)?(pnpm\s+install\b[^#]*)/)?.[1];
    if (
      command &&
      (!/(?:^|\s)--frozen-lockfile(?:\s|$)/.test(command.trim()) ||
        /--no-frozen-lockfile|--frozen-lockfile=false/.test(command))
    )
      errors.push(`${file}:${index + 1}: install must explicitly use --frozen-lockfile`);
  }
  return errors;
}
