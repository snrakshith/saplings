import type { GenerationProvider } from './index.js';
import {
  providerHttp,
  record,
  result,
  tokens,
  validate,
  type ProviderHttpOptions,
} from './provider-http.js';

export function createGeminiProvider(options: ProviderHttpOptions): GenerationProvider {
  const send = providerHttp(options);
  return {
    async generate(request, signal) {
      validate(request);
      if (!/^[A-Za-z0-9_.-]{1,128}$/.test(request.model)) throw new Error('Invalid Gemini model');
      const data = await send(
        'https://generativelanguage.googleapis.com/v1beta/models/' +
          request.model +
          ':generateContent',
        (key) => ({ 'x-goog-api-key': key }),
        {
          contents: [{ role: 'user', parts: [{ text: request.prompt }] }],
          generationConfig: { maxOutputTokens: request.maxOutputTokens, candidateCount: 1 },
        },
        signal,
      );
      const usage = record(data.usageMetadata);
      const candidates = data.candidates ?? [];
      if (!Array.isArray(candidates) || candidates.length > 1)
        throw new Error('Invalid generation candidates');
      const parts = candidates.length
        ? (record(record(candidates[0]).content ?? {}).parts ?? [])
        : [];
      if (!Array.isArray(parts)) throw new Error('Invalid generation content');
      const text = parts
        .map(record)
        .filter((part) => part.thought !== true && typeof part.text === 'string')
        .map((part) => part.text)
        .join('');
      return result(
        text,
        usage.promptTokenCount,
        tokens(usage.candidatesTokenCount ?? 0) + tokens(usage.thoughtsTokenCount ?? 0),
      );
    },
  };
}
