import type { GenerationResult } from './index.js';

/** Integer micro-currency units per million tokens; a trusted, versioned host rate card. */
export interface GenerationRate {
  currency: string;
  inputMicrosPerMillion: number;
  outputMicrosPerMillion: number;
}
export function estimateGenerationCost(
  usage: Pick<GenerationResult, 'inputTokens' | 'outputTokens'>,
  rate: GenerationRate,
) {
  if (!/^[A-Z]{3}$/.test(rate.currency)) throw new Error('Invalid billing currency');
  for (const n of [
    usage.inputTokens,
    usage.outputTokens,
    rate.inputMicrosPerMillion,
    rate.outputMicrosPerMillion,
  ])
    if (!Number.isSafeInteger(n) || n < 0) throw new Error('Invalid cost input');
  const numerator =
    BigInt(usage.inputTokens) * BigInt(rate.inputMicrosPerMillion) +
    BigInt(usage.outputTokens) * BigInt(rate.outputMicrosPerMillion);
  const micros = (numerator + 999999n) / 1000000n;
  if (micros > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('Cost exceeds integer range');
  return { currency: rate.currency, micros: Number(micros) };
}
