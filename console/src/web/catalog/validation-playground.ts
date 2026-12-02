import { z } from '@saplings/validations/native';

const schemas = {
  profile: z
    .object({ name: z.string().min(1).max(100), email: z.string().email(), active: z.boolean() })
    .strict(),
  quota: z.object({ metric: z.string().min(1).max(100), limit: z.number().int().min(0) }).strict(),
  tags: z.array(z.string().min(1).max(50)).max(20),
} as const;
export type ValidationExample = keyof typeof schemas;
export const examples: Record<ValidationExample, string> = {
  profile: '{"name":"Demo user","email":"demo@example.test","active":true}',
  quota: '{"metric":"reports.created","limit":100}',
  tags: '["saplings","console"]',
};

export function validateExample(example: ValidationExample, text: string) {
  if (text.length > 32768) throw new Error('Example exceeds 32 KiB.');
  const result = schemas[example].safeParse(JSON.parse(text));
  return result.success
    ? { success: true, data: result.data }
    : { success: false, issues: result.error.issues };
}
