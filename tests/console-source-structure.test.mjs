import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'vitest';

const source = fileURLToPath(new URL('../platforms/podium/src/', import.meta.url));
const moves = [
  ['web/app/Sidebar.tsx', 'web/app/navigation/Sidebar.tsx'],
  ['web/app/Brand.tsx', 'web/app/navigation/Brand.tsx'],
  ['web/app/UnlockConsole.tsx', 'web/app/auth/UnlockConsole.tsx'],
  ['web/app/PlatformOverview.tsx', 'web/app/overview/PlatformOverview.tsx'],
  ['web/app/NameEditor.tsx', 'web/app/overview/NameEditor.tsx'],
  ['web/app/GlobalDirectorySearch.tsx', 'web/app/overview/GlobalDirectorySearch.tsx'],
  ['web/app/DeveloperReferenceSearch.tsx', 'web/app/overview/DeveloperReferenceSearch.tsx'],
  ['web/app/MySettings.tsx', 'web/app/settings/MySettings.tsx'],
  ['web/app/MySessions.tsx', 'web/app/settings/MySessions.tsx'],
  ['web/app/PersonalSettingsForm.tsx', 'web/app/settings/PersonalSettingsForm.tsx'],
  ['web/app/personal-settings-api.ts', 'web/app/settings/personal-settings-api.ts'],
  ['web/app/AccessPreview.tsx', 'web/app/governance/AccessPreview.tsx'],
  ['web/app/OperatorGrants.tsx', 'web/app/governance/OperatorGrants.tsx'],
  ['web/app/ConsoleAudit.tsx', 'web/app/governance/ConsoleAudit.tsx'],
  [
    'web/app/PlatformOrganizationDirectory.tsx',
    'web/app/organizations/PlatformOrganizationDirectory.tsx',
  ],
  ['web/app/OrganizationMembers.tsx', 'web/app/organizations/OrganizationMembers.tsx'],
  ['web/app/OrganizationTeams.tsx', 'web/app/organizations/OrganizationTeams.tsx'],
  [
    'web/app/OrganizationProjectBindings.tsx',
    'web/app/organizations/OrganizationProjectBindings.tsx',
  ],
  [
    'web/app/OrganizationPermissionRequests.tsx',
    'web/app/organizations/OrganizationPermissionRequests.tsx',
  ],
  [
    'web/app/OrganizationServiceAccounts.tsx',
    'web/app/organizations/OrganizationServiceAccounts.tsx',
  ],
  [
    'web/app/OrganizationTeamScorecards.tsx',
    'web/app/organizations/OrganizationTeamScorecards.tsx',
  ],
  ['web/app/CustomerPortal.tsx', 'web/app/customer/CustomerPortal.tsx'],
  ['web/app/CustomerAccounts.tsx', 'web/app/customer/CustomerAccounts.tsx'],
  ['web/app/CustomerRuntimePanel.tsx', 'web/app/customer/CustomerRuntimePanel.tsx'],
  ['web/app/OfflinePreferences.tsx', 'web/app/customer/OfflinePreferences.tsx'],
  ['web/app/workspace-context.ts', 'web/app/workspace/workspace-context.ts'],
  ['web/tenants/TenantLoader.tsx', 'web/tenants/workspace/TenantLoader.tsx'],
  ['web/tenants/TenantWorkspace.tsx', 'web/tenants/workspace/TenantWorkspace.tsx'],
  ['web/tenants/workspace-navigation.ts', 'web/tenants/workspace/workspace-navigation.ts'],
  ['web/tenants/PlatformSummary.tsx', 'web/tenants/workspace/PlatformSummary.tsx'],
  ['web/tenants/ConfigEditor.tsx', 'web/tenants/configuration/ConfigEditor.tsx'],
  ['web/tenants/ConfigExport.tsx', 'web/tenants/configuration/ConfigExport.tsx'],
  ['web/tenants/EnvironmentComparison.tsx', 'web/tenants/configuration/EnvironmentComparison.tsx'],
  ['web/tenants/EnvironmentPlatform.tsx', 'web/tenants/configuration/EnvironmentPlatform.tsx'],
  ['web/tenants/EnvironmentPromotion.tsx', 'web/tenants/configuration/EnvironmentPromotion.tsx'],
  ['web/tenants/environment-comparison.ts', 'web/tenants/configuration/environment-comparison.ts'],
  ['web/tenants/RuntimeDirectory.tsx', 'web/tenants/runtime/RuntimeDirectory.tsx'],
  ['web/tenants/RuntimeInspection.tsx', 'web/tenants/runtime/RuntimeInspection.tsx'],
  ['web/tenants/RuntimeTenant.tsx', 'web/tenants/runtime/RuntimeTenant.tsx'],
  ['web/tenants/OffboardingWorkspace.tsx', 'web/tenants/runtime/OffboardingWorkspace.tsx'],
  [
    'web/tenants/KingsmanRedirectValidation.tsx',
    'web/identity/runtime/KingsmanRedirectValidation.tsx',
  ],
  ['web/tenants/KingsmanRuntimeAdmin.tsx', 'web/identity/runtime/KingsmanRuntimeAdmin.tsx'],
  ['web/tenants/HarborRuntimeWorkspace.tsx', 'web/gateway/runtime/HarborRuntimeWorkspace.tsx'],
  ['server/access-preview.ts', 'server/governance/access-preview.ts'],
  ['server/managed-grants.ts', 'server/governance/managed-grants.ts'],
  ['server/managed-grant-repository.ts', 'server/governance/managed-grant-repository.ts'],
  ['server/resource-accountability.ts', 'server/governance/resource-accountability.ts'],
  ['server/developer-teams.ts', 'server/teams/developer-teams.ts'],
  ['server/team-scorecard.ts', 'server/teams/team-scorecard.ts'],
  ['server/catalog-components.ts', 'server/catalog/catalog-components.ts'],
  ['server/catalog-repository-evidence.ts', 'server/catalog/catalog-repository-evidence.ts'],
  ['server/catalog-team-repositories.ts', 'server/catalog/catalog-team-repositories.ts'],
  ['server/guide-feedback.ts', 'server/catalog/guide-feedback.ts'],
  ['server/directory-search.ts', 'server/catalog/directory-search.ts'],
  ['server/personal-settings.ts', 'server/settings/personal-settings.ts'],
];

test('console capability modules own one canonical implementation', () => {
  for (const [legacy, canonical] of moves) {
    const actual = readFileSync(resolve(source, canonical), 'utf8');
    // Existing wrappers are transitional; do not require them to be retained.
    if (existsSync(resolve(source, legacy))) {
      const old = readFileSync(resolve(source, legacy), 'utf8');
      const statement = old.match(/^\/\/[^\n]*\nexport \* from '([^']+)';\s*$/);
      assert.ok(statement, legacy + ' must not contain another implementation');
      assert.equal(
        resolve(source, dirname(legacy), statement[1]),
        resolve(source, canonical.replace(/\.(tsx|ts)$/, '.js')),
      );
    }
    assert.ok(
      !/^\s*\/\/[^\n]*\nexport \* from /.test(actual),
      canonical + ' must own implementation',
    );
  }
});


test('Podium regression and simulation suites use one tests tree', () => {
  const root = resolve(source, '..');
  assert.ok(!existsSync(resolve(root, 'test')));
  assert.ok(!existsSync(resolve(root, 'fixtures')));
  assert.ok(existsSync(resolve(root, 'tests/fixtures/harness.mjs')));
  assert.ok(existsSync(resolve(root, 'tests/fixtures/project-self-service-crash.mjs')));
});
