import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod/v4';

export function registerPrompts(server: McpServer) {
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
              'Discover existing capabilities and review release gates before applying.\n' + goal,
          },
        },
      ],
    }),
  );
}
