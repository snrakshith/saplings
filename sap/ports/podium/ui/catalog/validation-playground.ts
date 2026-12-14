import { z } from '@saplings/uikit/validations/native';

const schemas = {
  profile: z
    .object({ name: z.string().min(1).max(100), email: z.string().email(), active: z.boolean() })
    .strict(),
  quota: z.object({ metric: z.string().min(1).max(100), limit: z.number().int().min(0) }).strict(),
  tags: z.array(z.string().min(1).max(50)).max(20),
  nested: z
    .object({
      team: z
        .object({
          name: z.string().min(1).max(100),
          members: z
            .array(z.object({ email: z.string().email(), enabled: z.boolean() }).strict())
            .min(1)
            .max(20),
        })
        .strict(),
    })
    .strict(),
  availability: z
    .object({
      username: z
        .string()
        .min(3)
        .max(40)
        .refine(
          async (value) => !['admin', 'reserved', 'support'].includes(value.toLowerCase()),
          'Fixture username is already reserved',
        ),
    })
    .strict(),
} as const;
export type ValidationExample = keyof typeof schemas;
export const examples: Record<ValidationExample, string> = {
  profile: '{"name":"Demo user","email":"demo@example.test","active":true}',
  quota: '{"metric":"reports.created","limit":100}',
  tags: '["saplings","console"]',
  nested: '{"team":{"name":"Demo","members":[{"email":"demo@example.test","enabled":true}]}}',
  availability: '{"username":"demo-user"}',
};

export async function validateExample(example: ValidationExample, text: string) {
  if (text.length > 32768) throw new Error('Example exceeds 32 KiB.');
  const result = await schemas[example].safeParseAsync(JSON.parse(text));
  return result.success
    ? { success: true, data: result.data }
    : { success: false, issues: result.error.issues };
}

export const invalidExamples: Record<ValidationExample, string> = {
  profile: '{"name":"","email":"invalid","active":"yes"}',
  quota: '{"metric":"","limit":-1}',
  tags: '[""]',
  nested: '{"team":{"name":"Demo","members":[{"email":"not-an-email","enabled":true}]}}',
  availability: '{"username":"admin"}',
};
