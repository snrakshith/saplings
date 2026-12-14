import { jsonObject } from './validation.ts';
export interface Question { prompt: string; choices: string[]; correct: number }
export interface AssessmentInput { questions: Question[]; passPercent: number; maxAttempts?:number }
export function assessmentInput(value: unknown): AssessmentInput | null {
  if (!jsonObject(value) || !Array.isArray(value.questions) || value.questions.length < 1 || value.questions.length > 30 ||
      typeof value.passPercent !== 'number' || !Number.isInteger(value.passPercent) || value.passPercent < 1 || value.passPercent > 100) return null;
  if(value.maxAttempts!==undefined&&(typeof value.maxAttempts!=='number'||!Number.isInteger(value.maxAttempts)||value.maxAttempts<1||value.maxAttempts>10))return null;
  const questions: Question[] = [];
  for (const item of value.questions) {
    if (!jsonObject(item) || typeof item.prompt !== 'string' || !item.prompt.trim() || item.prompt.length > 500 ||
      !Array.isArray(item.choices) || item.choices.length < 2 || item.choices.length > 6 ||
      !item.choices.every((v): v is string => typeof v === 'string' && !!v.trim() && v.length <= 300) ||
      typeof item.correct !== 'number' || !Number.isInteger(item.correct) || item.correct < 0 || item.correct >= item.choices.length) return null;
    questions.push({ prompt: item.prompt, choices: item.choices, correct: item.correct });
  }
  return { questions, passPercent: value.passPercent,...(value.maxAttempts===undefined?{}:{maxAttempts:value.maxAttempts as number}) };
}
