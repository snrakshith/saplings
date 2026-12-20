import { z } from 'zod';

export const registerSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  password: z.string().min(12).max(128),
});
export const loginSchema = z.object({ email: z.string().email(), password: z.string().min(1) });
export const taskStatus = z.enum(['todo', 'in_progress', 'done']);
export const createTaskSchema = z.object({
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().max(2000).default(''),
  status: taskStatus.default('todo'),
});
export const updateTaskSchema = createTaskSchema.partial().refine(
  (value) => Object.keys(value).length > 0, { message: 'At least one field is required' },
);
export const taskQuerySchema = z.object({
  cursor: z.string().regex(/^[a-f0-9]{24}$/i).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: taskStatus.optional(),
});
export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type TaskStatus = z.infer<typeof taskStatus>;
export type CreateTaskInput = z.input<typeof createTaskSchema>;
export type UpdateTaskInput = z.input<typeof updateTaskSchema>;
export type Task = { id: string; title: string; description: string; status: TaskStatus; createdAt: string; updatedAt: string };
export type User = { id: string; name: string; email: string; tenantId: string; role: 'owner' | 'member' };
export type TaskList = { data: Task[]; nextCursor: string | null };
export type ApiError = { type: string; title: string; status: number; detail: string; requestId?: string; errors?: unknown };
