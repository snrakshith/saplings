import { jsonObject, validName } from './validation.ts';
import type { JsonObject } from './contracts.ts';

export const features = [
  { id: 'flags', name: 'Dynamic configuration', label: 'Flag', initial: 'disabled', states: ['disabled', 'enabled'], example: { description: 'Enable search' } },
  { id: 'cms', name: 'CMS editor', label: 'Document', initial: 'draft', states: ['draft', 'published', 'archived'], example: { body: 'Document text' } },
  { id: 'forma', name: 'Forma', label: 'Form', initial: 'draft', states: ['draft', 'published', 'closed'], example: { questions: ['Feedback'] } },
  { id: 'lms', name: 'LMS', label: 'Course', initial: 'draft', states: ['draft', 'published', 'archived'], example: { lessons: ['Introduction'] } },
  { id: 'task-master', name: 'TaskMaster', label: 'Task', initial: 'todo', states: ['todo', 'doing', 'done'], example: { description: 'Review requirements' } },
  { id: 'vaulta', name: 'Vaulta', label: 'Text file', initial: 'active', states: ['active', 'trashed'], example: { content: 'File contents' } },
  { id: 'content-studio', name: 'Content Studio', label: 'Article', initial: 'draft', states: ['draft', 'review', 'published', 'archived'], example: { body: 'Article text' } },
  { id: 'web-builder', name: 'Web Builder', label: 'Page', initial: 'draft', states: ['draft', 'published', 'archived'], example: { blocks: ['Heading', 'Paragraph'] } },
  { id: 'business-suite', name: 'Business Suite', label: 'CRM lead', initial: 'new', states: ['new', 'qualified', 'won', 'lost'], example: { contact: 'Example contact' } },
] as const;
export type FeatureId = (typeof features)[number]['id'];
export interface SizaRecord { id: string; feature: FeatureId; name: string; data: JsonObject; state: string; revision: number; updatedAt: string; updatedBy: string }
export const findFeature = (id: unknown) => features.find((f) => f.id === id);
const text = (value: unknown) => typeof value === 'string' && value.trim().length > 0 && value.length <= 16000;
const strings = (value: unknown) => Array.isArray(value) && value.length > 0 && value.length <= 50 && value.every(text);
export function featureInput(feature: FeatureId, value: unknown): { name: string; data: JsonObject } | null {
  if (!jsonObject(value) || !validName(value.name) || !jsonObject(value.data)) return null;
  const d = value.data;
  const valid = feature === 'flags' ? text(d.description) && [d.enabledAccounts, d.disabledAccounts].every((x) => x === undefined || (Array.isArray(x) && x.length <= 200 && x.every(validName))) :
    feature === 'task-master' ? text(d.description) :
    feature === 'cms' || feature === 'content-studio' ? text(d.body) :
    feature === 'forma' ? strings(d.questions) :
    feature === 'lms' ? strings(d.lessons) :
    feature === 'vaulta' ? text(d.content) :
    feature === 'web-builder' ? strings(d.blocks) : text(d.contact);
  return valid ? { name: value.name, data: d } : null;
}
export function transitionAllowed(feature: FeatureId, from: string, to: string): boolean {
  const graph: Record<FeatureId, Record<string, string[]>> = {
    flags: { disabled: ['enabled'], enabled: ['disabled'] },
    cms: { draft: ['published', 'archived'], published: ['draft', 'archived'] },
    forma: { draft: ['published'], published: ['closed'], closed: ['draft'] },
    lms: { draft: ['published'], published: ['archived'] },
    'task-master': { todo: ['doing'], doing: ['todo', 'done'], done: ['todo'] },
    vaulta: { active: ['trashed'], trashed: ['active'] },
    'content-studio': { draft: ['review'], review: ['draft', 'published'], published: ['archived'] },
    'web-builder': { draft: ['published'], published: ['draft', 'archived'] },
    'business-suite': { new: ['qualified', 'lost'], qualified: ['won', 'lost'] },
  };
  return graph[feature][from]?.includes(to) ?? false;
}

export function evaluateFlag(record: SizaRecord, account: string): boolean {
  const disabled = record.data.disabledAccounts;
  const enabled = record.data.enabledAccounts;
  if (Array.isArray(disabled) && disabled.includes(account)) return false;
  if (Array.isArray(enabled) && enabled.includes(account)) return true;
  return record.state === 'enabled';
}
