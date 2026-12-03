import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

function requireEvidence(condition, message) {
  if (!condition) throw Error(message);
}

/** Fail closed on missing, failed or uninterpretable scanner evidence. */
export function sarifFailures(report) {
  requireEvidence(Array.isArray(report?.runs) && report.runs.length > 0, 'Missing SARIF runs');
  const failures = [];
  for (const run of report.runs) {
    requireEvidence(Array.isArray(run.results), 'Missing SARIF results');
    requireEvidence(run.tool?.driver?.name, 'Missing SARIF tool identity');
    requireEvidence(
      !(run.invocations ?? []).some((invocation) => invocation.executionSuccessful === false),
      'SARIF tool execution failed',
    );
    const rules = new Map(
      [run.tool.driver, ...(run.tool.extensions ?? [])]
        .flatMap((tool) => tool.rules ?? [])
        .map((rule) => [rule.id, rule]),
    );
    for (const result of run.results) {
      const rule = rules.get(result.ruleId);
      requireEvidence(rule, 'Unrecognized SARIF rule: ' + result.ruleId);
      const raw = rule.properties?.['security-severity'];
      const score = raw === undefined ? undefined : Number(raw);
      requireEvidence(
        score === undefined || (Number.isFinite(score) && score >= 0 && score <= 10),
        'Invalid security severity',
      );
      const level = result.level ?? rule.defaultConfiguration?.level;
      if (level === 'error' || (score !== undefined && score >= 7))
        failures.push(String(result.ruleId));
      else if (score === undefined)
        requireEvidence(['note', 'warning', 'none'].includes(level), 'Unknown SARIF severity');
    }
  }
  return failures;
}

export function zapFailures(report, target) {
  const origin = new URL(target).origin;
  requireEvidence(Array.isArray(report?.site) && report.site.length > 0, 'Missing ZAP sites');
  requireEvidence(
    report.site.some((site) => {
      try {
        return new URL(site['@name']).origin === origin;
      } catch {
        return false;
      }
    }),
    'ZAP report does not cover the requested target',
  );
  const failures = [];
  for (const site of report.site) {
    requireEvidence(Array.isArray(site.alerts), 'Missing ZAP alerts');
    for (const alert of site.alerts) {
      const risk = String(alert.riskcode);
      requireEvidence(/^[0-3]$/.test(risk), 'Invalid ZAP risk code');
      if (risk === '3') failures.push(String(alert.pluginid ?? alert.alert ?? 'high-risk alert'));
    }
  }
  return failures;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , mode, path, target] = process.argv;
  let failures;
  if (mode === 'sarif') {
    const reports = readdirSync(path).filter((name) => name.endsWith('.sarif'));
    requireEvidence(reports.length > 0, 'No SARIF reports found');
    failures = reports.flatMap((name) => sarifFailures(JSON.parse(readFileSync(join(path, name), 'utf8'))));
  } else if (mode === 'zap') {
    failures = zapFailures(JSON.parse(readFileSync(path, 'utf8')), target);
  } else throw Error('Usage: security-evidence.mjs sarif DIRECTORY | zap REPORT TARGET');
  if (failures.length) throw Error('Security policy failed: ' + failures.join(', '));
  console.log('Security evidence satisfies the high-severity gate.');
}
