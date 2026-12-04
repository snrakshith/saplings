import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

function requireEvidence(condition, message) {
  if (!condition) throw Error(message);
}

/** Fail closed on missing, failed or uninterpretable scanner evidence. */
export function sarifFailures(report, { includeLocations = false } = {}) {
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
      if (level === 'error' || (score !== undefined && score >= 7)) {
        const location = result.locations?.[0]?.physicalLocation;
        const suffix =
          includeLocations && location?.artifactLocation?.uri
            ? ' at ' + location.artifactLocation.uri + ':' + (location.region?.startLine ?? '?')
            : '';
        failures.push(String(result.ruleId) + suffix);
      } else if (score === undefined)
        requireEvidence(['note', 'warning', 'none'].includes(level), 'Unknown SARIF severity');
    }
  }
  return failures;
}

/** A nonzero audit exit is acceptable only with complete, below-threshold evidence. */
export function auditFailures(report, exitCode) {
  const severities = ['info', 'low', 'moderate', 'high', 'critical'];
  const counts = report?.metadata?.vulnerabilities;
  requireEvidence([0, 1].includes(exitCode), 'Dependency audit execution failed');
  requireEvidence(!report?.error && counts, 'Missing dependency audit metadata');
  requireEvidence(
    Number.isInteger(report.metadata.totalDependencies) && report.metadata.totalDependencies > 0,
    'Missing audited dependency count',
  );
  requireEvidence(
    severities.every((severity) => Number.isInteger(counts[severity]) && counts[severity] >= 0),
    'Invalid dependency severity totals',
  );
  requireEvidence(
    report.advisories && typeof report.advisories === 'object' && !Array.isArray(report.advisories),
    'Missing dependency advisories',
  );
  const advisories = Object.values(report.advisories);
  requireEvidence(
    advisories.every((advisory) => severities.includes(advisory?.severity)),
    'Unknown dependency advisory severity',
  );
  requireEvidence(
    severities.every(
      (severity) =>
        counts[severity] > 0 === advisories.some((advisory) => advisory.severity === severity),
    ),
    'Inconsistent dependency audit evidence',
  );
  requireEvidence(exitCode === 0 || advisories.length > 0, 'Dependency audit execution failed');
  console.log('Dependency severity totals: ' + JSON.stringify(counts));
  return advisories
    .filter((advisory) => ['high', 'critical'].includes(advisory.severity))
    .map((advisory) => String(advisory.id ?? advisory.module_name ?? advisory.severity));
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
    failures = reports.flatMap((name) =>
      sarifFailures(JSON.parse(readFileSync(join(path, name), 'utf8')), { includeLocations: true }),
    );
  } else if (mode === 'zap') {
    failures = zapFailures(JSON.parse(readFileSync(path, 'utf8')), target);
  } else if (mode === 'audit') {
    failures = auditFailures(JSON.parse(readFileSync(path, 'utf8')), Number(target));
  } else
    throw Error(
      'Usage: security-evidence.mjs sarif DIRECTORY | zap REPORT TARGET | audit REPORT EXIT_CODE',
    );
  if (failures.length) throw Error('Security policy failed: ' + failures.join(', '));
  console.log('Security evidence satisfies the high-severity gate.');
}
