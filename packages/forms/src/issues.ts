import type { ValidationIssue } from './types.js';
export type { ValidationIssue } from './types.js';

/** Preserve array indexes and nested field paths without interpreting them as object properties. */
export function groupIssues(issues: readonly ValidationIssue[]) {
  const fields = new Map<string, string[]>();
  const formErrors: string[] = [];
  for (const issue of issues) {
    if (!issue.path.length) {
      formErrors.push(issue.message);
      continue;
    }
    const key = JSON.stringify(issue.path.map((part) => String(part)));
    const messages = fields.get(key) ?? [];
    messages.push(issue.message);
    fields.set(key, messages);
  }
  return { fields, formErrors };
}
