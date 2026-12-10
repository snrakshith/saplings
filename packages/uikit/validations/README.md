# @saplings/validations

Use Zod-compatible schemas through the Saplings package, or opt into the independent native parser.

## Install

```bash
npm install @saplings/validations
```

## Quick start

```ts
import { z } from '@saplings/validations';

const Project = z.object({ name: z.string().min(1).max(80) });
type Project = z.infer<typeof Project>;

const parsed = Project.safeParse({ name: 'My project' });
if (parsed.success) {
  const project: Project = parsed.data;
  console.log(project.name);
}
```

## API and integration

- The root delegates to the pinned upstream Zod v4 dependency. Use `/v3` for the v3-compatible API and `/mini` or `/v4/mini` for the mini entry point.
- Use `safeParse` for untrusted values and `safeParseAsync` when a schema performs asynchronous checks. Handle the reported issues at the input boundary.
- `/native` is an independent ESM parser with its own semantics and limits. Upstream packages importing `zod` directly resolve Zod through their own dependency.

Read the [integration guide](https://github.com/snrakshith/saplings/blob/main/docs/technical-specifications/VALIDATIONS.md) for configuration and operational details.

## Validate at every trust boundary

1. Use the root Zod-compatible entry point for shared form and API schemas. Define a narrow schema for each request and only use the successfully parsed data.
2. For async refinements, await safeParseAsync; keep authorization and expensive database checks under application control. Do not return internal validation details or sensitive data unnecessarily.
3. Choose /native only when its documented supported semantics match your needs. Do not assume all Zod plugins or schemas are interchangeable across entry points.
4. Verify missing fields, unknown fields, bounds, transforms and asynchronous failures. Run pnpm run test:validation:compat and pnpm run typecheck:validation:compat from a checkout when changing compatibility behavior.
