// Exact retired source re-exports, verified against their Git blob hashes.
// Audit only: runtime code must never import this map.
export const sourceAliases = {
  'src/server/access-preview.ts': 'src/server/governance/access-preview.ts',
  'src/server/adapter-governance.ts': 'src/server/adapters/adapter-governance.ts',
  'src/server/adapter-probe-fixture.ts': 'src/server/adapters/adapter-probe-fixture.ts',
  'src/server/adapter-probe-native.ts': 'src/server/adapters/adapter-probe-native.ts',
  'src/server/application-golden-path-mock.ts':
    'src/server/applications/application-golden-path-mock.ts',
  'src/server/application-journey.ts': 'src/server/applications/application-journey.ts',
  'src/server/aws-inventory-graph.ts': 'src/server/infrastructure/aws-inventory-graph.ts',
  'src/server/batch-11.ts': 'src/server/applications/batch-11.ts',
  'src/server/catalog-components.ts': 'src/server/catalog/catalog-components.ts',
  'src/server/catalog-repository-evidence.ts': 'src/server/catalog/catalog-repository-evidence.ts',
  'src/server/catalog-team-repositories.ts': 'src/server/catalog/catalog-team-repositories.ts',
  'src/server/customer-accounts.ts': 'src/server/customers/customer-accounts.ts',
  'src/server/customer-membership-effects.ts':
    'src/server/customers/customer-membership-effects.ts',
  'src/server/customer-runtime.ts': 'src/server/customers/customer-runtime.ts',
  'src/server/customer-service.ts': 'src/server/customers/customer-service.ts',
  'src/server/deployment-diff.ts': 'src/server/infrastructure/deployment-diff.ts',
  'src/server/developer-teams.ts': 'src/server/teams/developer-teams.ts',
  'src/server/directory-search.ts': 'src/server/catalog/directory-search.ts',
  'src/server/guide-feedback.ts': 'src/server/catalog/guide-feedback.ts',
  'src/server/host-providers.ts': 'src/server/infrastructure/host-providers.ts',
  'src/server/infrastructure-batch8.ts': 'src/server/infrastructure/infrastructure-batch8.ts',
  'src/server/infrastructure-dispatch.ts': 'src/server/infrastructure/infrastructure-dispatch.ts',
  'src/server/infrastructure-governance.ts':
    'src/server/infrastructure/infrastructure-governance.ts',
  'src/server/infrastructure-lineage.ts': 'src/server/infrastructure/infrastructure-lineage.ts',
  'src/server/infrastructure-operations.ts':
    'src/server/infrastructure/infrastructure-operations.ts',
  'src/server/infrastructure-store.ts': 'src/server/infrastructure/infrastructure-store.ts',
  'src/server/managed-grant-repository.ts': 'src/server/governance/managed-grant-repository.ts',
  'src/server/managed-grants.ts': 'src/server/governance/managed-grants.ts',
  'src/server/opentofu-host.ts': 'src/server/infrastructure/opentofu-host.ts',
  'src/server/personal-settings.ts': 'src/server/settings/personal-settings.ts',
  'src/server/postgres-audit-migration.ts':
    'src/server/persistence/postgres/postgres-audit-migration.ts',
  'src/server/postgres-audit-repository.ts':
    'src/server/persistence/postgres/postgres-audit-repository.ts',
  'src/server/postgres-config-migration.ts':
    'src/server/persistence/postgres/postgres-config-migration.ts',
  'src/server/postgres-control-migration.ts':
    'src/server/persistence/postgres/postgres-control-migration.ts',
  'src/server/postgres-draft-repository.ts':
    'src/server/persistence/postgres/postgres-draft-repository.ts',
  'src/server/postgres-host-coordination.ts':
    'src/server/persistence/postgres/postgres-host-coordination.ts',
  'src/server/postgres-managed-grants.ts':
    'src/server/persistence/postgres/postgres-managed-grants.ts',
  'src/server/postgres-platform-repository.ts':
    'src/server/persistence/postgres/postgres-platform-repository.ts',
  'src/server/postgres-release-reference-migration.ts':
    'src/server/persistence/postgres/postgres-release-reference-migration.ts',
  'src/server/postgres-release-repository.ts':
    'src/server/persistence/postgres/postgres-release-repository.ts',
  'src/server/postgres-repository.ts': 'src/server/persistence/postgres/postgres-repository.ts',
  'src/server/resource-accountability.ts': 'src/server/governance/resource-accountability.ts',
  'src/server/team-scorecard.ts': 'src/server/teams/team-scorecard.ts',
  'src/web/app/AccessPreview.tsx': 'src/web/app/governance/AccessPreview.tsx',
  'src/web/app/Brand.tsx': 'src/web/app/navigation/Brand.tsx',
  'src/web/app/ConsoleAudit.tsx': 'src/web/app/governance/ConsoleAudit.tsx',
  'src/web/app/CustomerAccounts.tsx': 'src/web/app/customer/CustomerAccounts.tsx',
  'src/web/app/CustomerPortal.tsx': 'src/web/app/customer/CustomerPortal.tsx',
  'src/web/app/CustomerRuntimePanel.tsx': 'src/web/app/customer/CustomerRuntimePanel.tsx',
  'src/web/app/DeveloperReferenceSearch.tsx': 'src/web/app/overview/DeveloperReferenceSearch.tsx',
  'src/web/app/GlobalDirectorySearch.tsx': 'src/web/app/overview/GlobalDirectorySearch.tsx',
  'src/web/app/MySessions.tsx': 'src/web/app/settings/MySessions.tsx',
  'src/web/app/MySettings.tsx': 'src/web/app/settings/MySettings.tsx',
  'src/web/app/NameEditor.tsx': 'src/web/app/overview/NameEditor.tsx',
  'src/web/app/OfflinePreferences.tsx': 'src/web/app/customer/OfflinePreferences.tsx',
  'src/web/app/OperatorGrants.tsx': 'src/web/app/governance/OperatorGrants.tsx',
  'src/web/app/OrganizationMembers.tsx': 'src/web/app/organizations/OrganizationMembers.tsx',
  'src/web/app/OrganizationPermissionRequests.tsx':
    'src/web/app/organizations/OrganizationPermissionRequests.tsx',
  'src/web/app/OrganizationProjectBindings.tsx':
    'src/web/app/organizations/OrganizationProjectBindings.tsx',
  'src/web/app/OrganizationServiceAccounts.tsx':
    'src/web/app/organizations/OrganizationServiceAccounts.tsx',
  'src/web/app/OrganizationTeamScorecards.tsx':
    'src/web/app/organizations/OrganizationTeamScorecards.tsx',
  'src/web/app/OrganizationTeams.tsx': 'src/web/app/organizations/OrganizationTeams.tsx',
  'src/web/app/PersonalSettingsForm.tsx': 'src/web/app/settings/PersonalSettingsForm.tsx',
  'src/web/app/PlatformOrganizationDirectory.tsx':
    'src/web/app/organizations/PlatformOrganizationDirectory.tsx',
  'src/web/app/PlatformOverview.tsx': 'src/web/app/overview/PlatformOverview.tsx',
  'src/web/app/Sidebar.tsx': 'src/web/app/navigation/Sidebar.tsx',
  'src/web/app/UnlockConsole.tsx': 'src/web/app/auth/UnlockConsole.tsx',
  'src/web/app/personal-settings-api.ts': 'src/web/app/settings/personal-settings-api.ts',
  'src/web/catalog/AdapterGovernanceWorkspace.tsx':
    'src/web/catalog/adapters/AdapterGovernanceWorkspace.tsx',
  'src/web/catalog/AdapterSetup.tsx': 'src/web/catalog/adapters/AdapterSetup.tsx',
  'src/web/catalog/AwsDependencyInventory.tsx':
    'src/web/catalog/infrastructure/AwsDependencyInventory.tsx',
  'src/web/catalog/AwsInventoryWorkspace.tsx':
    'src/web/catalog/infrastructure/AwsInventoryWorkspace.tsx',
  'src/web/catalog/Batch11Workspace.tsx': 'src/web/catalog/scaffolding/Batch11Workspace.tsx',
  'src/web/catalog/Batch9Workspace.tsx': 'src/web/catalog/scaffolding/Batch9Workspace.tsx',
  'src/web/catalog/BrandingStudio.tsx': 'src/web/catalog/design/BrandingStudio.tsx',
  'src/web/catalog/CatalogComponents.tsx': 'src/web/catalog/design/CatalogComponents.tsx',
  'src/web/catalog/ComponentPlayground.tsx': 'src/web/catalog/design/ComponentPlayground.tsx',
  'src/web/catalog/DeveloperGuide.tsx': 'src/web/catalog/developer/DeveloperGuide.tsx',
  'src/web/catalog/DeveloperPlayground.tsx': 'src/web/catalog/developer/DeveloperPlayground.tsx',
  'src/web/catalog/GitHubEvidence.tsx': 'src/web/catalog/quality/GitHubEvidence.tsx',
  'src/web/catalog/GoldenPathWorkspace.tsx': 'src/web/catalog/scaffolding/GoldenPathWorkspace.tsx',
  'src/web/catalog/InfisicalPlanner.tsx': 'src/web/catalog/infrastructure/InfisicalPlanner.tsx',
  'src/web/catalog/InfrastructureDiagnostics.tsx':
    'src/web/catalog/infrastructure/InfrastructureDiagnostics.tsx',
  'src/web/catalog/InfrastructureGovernance.tsx':
    'src/web/catalog/infrastructure/InfrastructureGovernance.tsx',
  'src/web/catalog/InfrastructureLifecycle.tsx':
    'src/web/catalog/infrastructure/InfrastructureLifecycle.tsx',
  'src/web/catalog/InfrastructureOperations.tsx':
    'src/web/catalog/infrastructure/InfrastructureOperations.tsx',
  'src/web/catalog/InfrastructurePreview.tsx':
    'src/web/catalog/infrastructure/InfrastructurePreview.tsx',
  'src/web/catalog/IntegrationToolsWorkspace.tsx':
    'src/web/catalog/developer/IntegrationToolsWorkspace.tsx',
  'src/web/catalog/LocalizationStudio.tsx': 'src/web/catalog/design/LocalizationStudio.tsx',
  'src/web/catalog/QualityEvidence.tsx': 'src/web/catalog/quality/QualityEvidence.tsx',
  'src/web/catalog/RuntimeSecurityWorkspace.tsx':
    'src/web/catalog/quality/RuntimeSecurityWorkspace.tsx',
  'src/web/catalog/ScaffoldPreview.tsx': 'src/web/catalog/scaffolding/ScaffoldPreview.tsx',
  'src/web/catalog/ScorecardWorkspace.tsx': 'src/web/catalog/quality/ScorecardWorkspace.tsx',
  'src/web/catalog/SecurityEvidenceWorkspace.tsx':
    'src/web/catalog/quality/SecurityEvidenceWorkspace.tsx',
  'src/web/catalog/SoftwareReleases.tsx': 'src/web/catalog/quality/SoftwareReleases.tsx',
  'src/web/catalog/StateResourcePlayground.tsx':
    'src/web/catalog/developer/StateResourcePlayground.tsx',
  'src/web/catalog/TeamAdministration.tsx': 'src/web/catalog/teams/TeamAdministration.tsx',
  'src/web/catalog/TelemetryPlanner.tsx': 'src/web/catalog/infrastructure/TelemetryPlanner.tsx',
  'src/web/catalog/ToolkitExamples.tsx': 'src/web/catalog/developer/ToolkitExamples.tsx',
  'src/web/catalog/ValidationPlayground.tsx': 'src/web/catalog/developer/ValidationPlayground.tsx',
  'src/web/catalog/WorkloadPlanner.tsx': 'src/web/catalog/infrastructure/WorkloadPlanner.tsx',
  'src/web/services/AIGovernance.tsx': 'src/web/services/ai/AIGovernance.tsx',
  'src/web/services/BillingLifecycle.tsx': 'src/web/services/commerce/BillingLifecycle.tsx',
  'src/web/services/BillingQuote.tsx': 'src/web/services/commerce/BillingQuote.tsx',
  'src/web/services/CommerceCreate.tsx': 'src/web/services/commerce/CommerceCreate.tsx',
  'src/web/services/ConfigDiff.tsx': 'src/web/services/configuration/ConfigDiff.tsx',
  'src/web/services/ConfigGovernance.tsx': 'src/web/services/configuration/ConfigGovernance.tsx',
  'src/web/services/ConfigReleaseControls.tsx':
    'src/web/services/configuration/ConfigReleaseControls.tsx',
  'src/web/services/EntitlementEditor.tsx': 'src/web/services/commerce/EntitlementEditor.tsx',
  'src/web/services/FindingHistory.tsx': 'src/web/services/operations/FindingHistory.tsx',
  'src/web/services/GovernedStorageActions.tsx':
    'src/web/services/storage/GovernedStorageActions.tsx',
  'src/web/services/GroundedDeveloperAssistant.tsx':
    'src/web/services/ai/GroundedDeveloperAssistant.tsx',
  'src/web/services/GrowthManagement.tsx': 'src/web/services/analytics/GrowthManagement.tsx',
  'src/web/services/InvoiceDetail.tsx': 'src/web/services/commerce/InvoiceDetail.tsx',
  'src/web/services/LiveAI.tsx': 'src/web/services/ai/LiveAI.tsx',
  'src/web/services/MachineCredentials.tsx': 'src/web/services/runtime/MachineCredentials.tsx',
  'src/web/services/MetadataEditor.tsx': 'src/web/services/storage/MetadataEditor.tsx',
  'src/web/services/Miner.tsx': 'src/web/services/analytics/Miner.tsx',
  'src/web/services/MinerExperiments.tsx': 'src/web/services/analytics/MinerExperiments.tsx',
  'src/web/services/MinerResults.tsx': 'src/web/services/analytics/MinerResults.tsx',
  'src/web/services/MinerTargeting.tsx': 'src/web/services/analytics/MinerTargeting.tsx',
  'src/web/services/NotificationManagement.tsx':
    'src/web/services/notifications/NotificationManagement.tsx',
  'src/web/services/NotificationPreview.tsx':
    'src/web/services/notifications/NotificationPreview.tsx',
  'src/web/services/Operations.tsx': 'src/web/services/operations/Operations.tsx',
  'src/web/services/PlanEntitlementMapping.tsx':
    'src/web/services/commerce/PlanEntitlementMapping.tsx',
  'src/web/services/PlanLifecycle.tsx': 'src/web/services/commerce/PlanLifecycle.tsx',
  'src/web/services/ProductAnalytics.tsx': 'src/web/services/analytics/ProductAnalytics.tsx',
  'src/web/services/QuotaEditor.tsx': 'src/web/services/storage/QuotaEditor.tsx',
  'src/web/services/RealtimeDiagnostics.tsx': 'src/web/services/operations/RealtimeDiagnostics.tsx',
  'src/web/services/RefundReview.tsx': 'src/web/services/commerce/RefundReview.tsx',
  'src/web/services/RemoteConfig.tsx': 'src/web/services/configuration/RemoteConfig.tsx',
  'src/web/services/RuntimeApiExplorer.tsx': 'src/web/services/runtime/RuntimeApiExplorer.tsx',
  'src/web/services/StorageUploadRequest.tsx': 'src/web/services/storage/StorageUploadRequest.tsx',
  'src/web/services/SubscriptionQuote.tsx': 'src/web/services/commerce/SubscriptionQuote.tsx',
  'src/web/services/SupportTicketDetails.tsx': 'src/web/services/support/SupportTicketDetails.tsx',
  'src/web/services/TicketAssignment.tsx': 'src/web/services/support/TicketAssignment.tsx',
  'src/web/services/TicketTransitions.tsx': 'src/web/services/support/TicketTransitions.tsx',
  'src/web/services/TypedConfigEditor.tsx': 'src/web/services/configuration/TypedConfigEditor.tsx',
  'src/web/services/WorkflowReportGovernance.tsx':
    'src/web/services/operations/WorkflowReportGovernance.tsx',
  'src/web/tenants/ConfigEditor.tsx': 'src/web/tenants/configuration/ConfigEditor.tsx',
  'src/web/tenants/ConfigExport.tsx': 'src/web/tenants/configuration/ConfigExport.tsx',
  'src/web/tenants/EnvironmentComparison.tsx':
    'src/web/tenants/configuration/EnvironmentComparison.tsx',
  'src/web/tenants/EnvironmentPlatform.tsx':
    'src/web/tenants/configuration/EnvironmentPlatform.tsx',
  'src/web/tenants/EnvironmentPromotion.tsx':
    'src/web/tenants/configuration/EnvironmentPromotion.tsx',
  'src/web/tenants/HarborRuntimeWorkspace.tsx':
    'src/web/gateway/runtime/HarborRuntimeWorkspace.tsx',
  'src/web/tenants/KingsmanRedirectValidation.tsx':
    'src/web/identity/runtime/KingsmanRedirectValidation.tsx',
  'src/web/tenants/KingsmanRuntimeAdmin.tsx': 'src/web/identity/runtime/KingsmanRuntimeAdmin.tsx',
  'src/web/tenants/OffboardingWorkspace.tsx': 'src/web/tenants/runtime/OffboardingWorkspace.tsx',
  'src/web/tenants/PlatformSummary.tsx': 'src/web/tenants/workspace/PlatformSummary.tsx',
  'src/web/tenants/RuntimeDirectory.tsx': 'src/web/tenants/runtime/RuntimeDirectory.tsx',
  'src/web/tenants/RuntimeInspection.tsx': 'src/web/tenants/runtime/RuntimeInspection.tsx',
  'src/web/tenants/RuntimeTenant.tsx': 'src/web/tenants/runtime/RuntimeTenant.tsx',
  'src/web/tenants/TenantLoader.tsx': 'src/web/tenants/workspace/TenantLoader.tsx',
  'src/web/tenants/TenantWorkspace.tsx': 'src/web/tenants/workspace/TenantWorkspace.tsx',
  'src/web/tenants/workspace-navigation.ts': 'src/web/tenants/workspace/workspace-navigation.ts',
};
