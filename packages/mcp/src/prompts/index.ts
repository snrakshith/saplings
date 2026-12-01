import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod/v4';

export function registerPrompts(server: McpServer) {
  server.registerPrompt(
    'project_management_saas',
    {
      description: 'Guide an agent through a multi-tenant project management SaaS implementation.',
      argsSchema: z.object({ goal: z.string().trim().min(1).max(4000) }),
    },
    ({ goal }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text:
              'Use list_packages, search_capabilities and exact-version contracts. Call list_scaffolds and create_application with profile project-management, then generate_form, generate_data_grid and generate_dashboard. Configure verified Kingsman identity, server-side RBAC, tenant storage, billing, audit and notifications. Generate Vitest and Playwright tests, AWS and quality previews. Review release blockers; never auto-apply. Goal: ' +
              goal,
          },
        },
      ],
    }),
  );
  server.registerPrompt(
    'security_review',
    {
      description: 'Review tenant isolation, authentication and release gates.',
      argsSchema: z.object({ goal: z.string().trim().min(1).max(4000) }),
    },
    ({ goal }) => ({
      messages: [
        {
          role: 'user',
          content: { type: 'text', text: 'Review tenant isolation and release gates.\n' + goal },
        },
      ],
    }),
  );
  server.registerPrompt(
    'saas_architecture',
    {
      description: 'Plan a SaaS with existing Saplings capabilities.',
      argsSchema: z.object({ goal: z.string().trim().min(1).max(4000) }),
    },
    ({ goal }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text:
              'Discover existing capabilities, call list_scaffolds and create_application for a matching profile, and review release gates before applying.\n' +
              goal,
          },
        },
      ],
    }),
  );
}
