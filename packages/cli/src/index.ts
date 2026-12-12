#!/usr/bin/env node
import { promises as fs } from 'node:fs';
import { resolve } from 'node:path';
import { runScan, generateSarif } from '@saplings/security';
import {
  coverageSummary,
  saasFeatures,
  securityScanners,
  expansionCandidates,
  expansionProfiles,
  packageExpansions,
  crossCuttingExpansions,
  planExpansionProfile,
} from '@saplings/catalog';
function arg(name: string) {
  const i = process.argv.indexOf(name);
  return i < 0 ? undefined : process.argv[i + 1];
}
const command = process.argv[2] ?? 'help';
async function main() {
  if (command === 'delivery') {
    const { deliveryReader } = await import('./delivery-read.js');
    const [domain, view, ...extra] = process.argv.slice(3);
    if (
      extra.length ||
      !['flow', 'altair'].includes(domain ?? '') ||
      !['dashboard', 'inventory'].includes(view ?? '')
    )
      throw Error('Usage: sapling delivery flow|altair dashboard|inventory');
    const read = deliveryReader(process.env, domain!);
    console.log(JSON.stringify(await read(view!), null, 2));
    return;
  }
  if (command === 'mcp') {
    const { runMcp, applyPlanFile } = await import('@saplings/mcp');
    const args = process.argv.slice(3);
    if (args[0] === '--delivery-read' && args.length === 2) {
      const { deliveryReader } = await import('./delivery-read.js');
      const read = deliveryReader(process.env, args[1]!);
      await runMcp([], {
        readDeliveryDashboard: (signal) => read('dashboard', signal),
        readDeliveryInventory: (signal) => read('inventory', signal),
      });
      return;
    }
    if (args[0] === 'apply' && args.length === 4 && args[3] === '--confirm') {
      const result = await applyPlanFile(args[1], args[2]);
      console.log(JSON.stringify(result, null, 2));
      return;
    }
    if (args[0] === '--quality-bundle' && args.length === 3) {
      const { createBundleQualityCheck } = await import('./mcp-quality.js');
      const runQualityChecks = await createBundleQualityCheck(args[1], Number(args[2]));
      // Explicit CLI host opt-in authorizes only the fixed, argument-free check.
      await runMcp([], {
        runQualityChecks,
        confirmMutation: (review) =>
          review.tool === 'run_quality_checks' && JSON.stringify(review.arguments) === '{}',
      });
      return;
    }
    if (args[0] === '--scan-root' && args.length === 2) {
      const root = await fs.realpath(resolve(args[1]));
      if (root === resolve(root, '..') || !(await fs.stat(root)).isDirectory())
        throw new Error('Choose a specific project directory');
      await fs.access(resolve(root, 'package.json'));
      await runMcp([], {
        confirmMutation: (review) =>
          review.tool === 'scan_security' && JSON.stringify(review.arguments) === '{}',
        scanWorkspace: async () => {
          const report = await runScan({
            root,
            maxFiles: 500,
            maxFileBytes: 100000,
            maxFindings: 100,
          });
          return {
            scannedFiles: report.scannedFiles,
            executedScannerIds: report.executedScannerIds,
            notExecutedScannerIds: report.notExecutedScannerIds,
            failedScannerIds: report.failedScannerIds,
            coverage: report.coverage,
            findings: report.findings.map(({ scannerId, checkId, severity, remediation }) => ({
              scannerId,
              checkId,
              severity,
              remediation,
            })),
            notes: report.notes,
          };
        },
      });
      return;
    }
    await runMcp(args);
    return;
  }
  if (command === 'templates') {
    const { categoryTemplates, createCatalog, loadSnapshot } = await import('@saplings/mcp');
    if (process.argv[3] !== 'list' || process.argv.length !== 4)
      throw Error('Usage: sapling templates list');
    console.log(JSON.stringify(categoryTemplates(createCatalog(loadSnapshot())), null, 2));
    return;
  }
  if (command === 'create') {
    const template = arg('--template');
    if (process.argv.includes('--template')) {
      const path = arg('--path');
      const name = arg('--name');
      if (!template || !path || !name || !process.argv.includes('--confirm'))
        throw Error('Template creation requires --template, --path, --name and --confirm');
      const { categoryApplication, createCatalog, loadSnapshot, applyGenerationPlan } =
        await import('@saplings/mcp');
      const foundation = arg('--foundation');
      if (
        process.argv.includes('--foundation') &&
        foundation !== 'starter' &&
        foundation !== 'local'
      )
        throw Error('Foundation must be starter or local');
      const plan = categoryApplication(
        createCatalog(loadSnapshot()),
        name,
        template,
        foundation as 'starter' | 'local' | undefined,
      );
      const result = await applyGenerationPlan(plan, path);
      console.log(
        JSON.stringify({ ...result, commands: plan.commands, notes: plan.notes }, null, 2),
      );
      return;
    }
    const { scaffoldApp } = await import('./scaffold.js');
    const path = arg('--path');
    const name = arg('--name');
    if (!path || !name) throw Error('create requires --path and --name');
    await scaffoldApp(path, name);
    console.log('Created ' + path);
    return;
  }
  if (command === 'init') {
    const { initializeQualityConfig } = await import('./init.js');
    const path = arg('--path') ?? 'sapling.config.mjs';
    await initializeQualityConfig(path, arg('--base-url'));
    console.log('Created ' + path);
    return;
  }
  if (command === 'quality') {
    const { runQualityCli } = await import('./quality.js');
    await runQualityCli(process.argv.slice(3));
    return;
  }
  if (command === 'expansion') {
    const args = process.argv.slice(3);
    if (args.length === 0 || (args.length === 1 && args[0] === 'list')) {
      console.log(
        JSON.stringify(
          {
            previewOnly: true,
            qualified: false,
            candidates: expansionCandidates,
            profiles: expansionProfiles,
            packageExpansions,
            crossCuttingExpansions,
          },
          null,
          2,
        ),
      );
      return;
    }
    if (args.length === 2 && args[0] === 'plan') {
      console.log(JSON.stringify(planExpansionProfile(args[1]), null, 2));
      return;
    }
    throw Error('Usage: sapling expansion [list | plan PROFILE]');
  }
  if (command === 'catalog') {
    console.log(
      JSON.stringify({ summary: coverageSummary(), saasFeatures, securityScanners }, null, 2),
    );
    return;
  }
  if (command === 'scan') {
    const path = arg('--path') ?? process.cwd();
    const url = arg('--url');
    const allow = (arg('--allow-host') ?? '').split(',').filter(Boolean);
    const output = arg('--format') ?? 'json';
    const reports = arg('--reports'),
      dns = arg('--dns-config'),
      intel = arg('--threat-intel');
    const report = await runScan({
      root: path,
      url,
      allowedHosts: allow,
      reports: reports ? JSON.parse(await fs.readFile(reports, 'utf8')) : undefined,
      dns: dns ? JSON.parse(await fs.readFile(dns, 'utf8')) : undefined,
      threatIntelligence: intel ? JSON.parse(await fs.readFile(intel, 'utf8')) : undefined,
    });
    console.log(JSON.stringify(output === 'sarif' ? generateSarif(report) : report, null, 2));
    if (
      process.argv.includes('--require-all') &&
      (report.notExecutedScannerIds.length ||
        report.failedScannerIds.length ||
        report.coverage.truncated ||
        report.coverage.findingsTruncated)
    )
      process.exitCode = 3;
    else if (report.findings.some((f) => ['high', 'critical'].includes(f.severity)))
      process.exitCode = 2;
    return;
  }
  if (command === 'doctor') {
    console.log(
      JSON.stringify(
        {
          status: 'v0.8-reference-implementation',
          warnings: [
            'No external providers or Postgres instance were validated by this CLI.',
            'In-memory state is non-durable; use transactional Postgres and shared rate state.',
            'Scanner supports static, passive, configured DNS and evidence import; no vendor check parity.',
            'Do not use raw client tenant headers as authenticated tenant identity.',
            'Configure and verify providers, resource authorization, DB RLS, WAF, testing and recovery before production.',
          ],
          coverage: coverageSummary(),
        },
        null,
        2,
      ),
    );
    return;
  }
  console.log(
    'Sapling CLI\n  mcp [--http | --scan-root DIR] Run the Saplings MCP server\n  delivery flow|altair dashboard|inventory Read host-bound Podium scope\n  mcp --delivery-read flow|altair Read host-bound Podium scope via stdio\n  mcp --quality-bundle DIR BUDGET_KB Run host-selected bundle checks\n  mcp apply PLAN NEW_DIR --confirm Materialize a reviewed preview\n  create --path DIR --name NAME  Scaffold a local HTTP service\n  templates list                  List category starter templates\n  create --template ID --path DIR --name NAME --confirm  Generate a category monorepo\n  init [--path FILE] [--base-url URL]  Create a quality starter config\n  catalog                         Print master feature/scanner catalog\n  expansion [list | plan PROFILE] Preview proposed SaaS domain dependencies\n  scan --path . [--url URL --allow-host hostname] [--format sarif|json] [--reports FILE] [--dns-config FILE] [--threat-intel FILE] [--require-all]\n  quality [command]               Run full-stack quality checks\n  doctor                          Display production-readiness warnings',
  );
}
main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
