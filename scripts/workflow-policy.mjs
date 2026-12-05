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

// The repository uses block-style workflow triggers. Disallow automatic push
// execution, and require main-targeted, unfiltered PR checks for merge gates.
export function checkWorkflowTriggers(source, file) {
  const errors = [];
  const header = source.match(/^on:\s*\n((?:[ \t]+[^\n]*\n|\n)*)/m);
  if (!header) return [file + ': expected block-style workflow triggers'];
  const events = [...header[1].matchAll(/^  ([a-z_]+):[^\n]*$/gm)].map((match) => match[1]);
  const allowed = new Set(['pull_request', 'workflow_dispatch', 'schedule', 'workflow_call']);
  for (const event of events) {
    if (!allowed.has(event)) errors.push(file + ': prohibited trigger ' + event);
  }
  if (!events.length) errors.push(file + ': no recognized triggers');
  if (events.includes('pull_request')) {
    const pr = header[1].match(/^  pull_request:\n((?:    [^\n]*\n)*)/m)?.[1] ?? '';
    if (pr.trim() !== 'branches: [main]')
      errors.push(file + ': PR trigger must target main without path filters');
  }
  if (events.includes('schedule') && !['devsecops.yml', 'quality-scheduled.yml'].includes(file))
    errors.push(file + ': unapproved scheduled workflow');
  if (events.includes('workflow_call') && file !== 'fortnightly-gate.yml')
    errors.push(file + ': unapproved reusable workflow');
  return errors;
}
