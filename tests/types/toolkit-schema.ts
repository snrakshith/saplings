import { z } from '@saplings/validations';
import { validateSchema } from '../../packages/forms/dist/index.js';
const schema = z.object({ email: z.string().email() });
const result = validateSchema(schema, { email: 'a@example.test' });
void result;
