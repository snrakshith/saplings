import { validName } from './validation.ts';
export const validFileName = (v: unknown): v is string => typeof v === 'string' && v.trim() === v && v.length > 0 && v.length <= 120 && v !== '.' && v !== '..' && !/[\\/\x00-\x1f\x7f]/.test(v);
export const validFolderId = (v: unknown): v is string | null => v === null || validName(v);
export interface VaultaItem { id: string; kind: 'folder' | 'file'; name: string; parentId: string | null; ownerId: string; size: number; trashed: boolean; starred: boolean; revision: number; updatedAt: string }
