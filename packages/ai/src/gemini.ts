import type { GenerationProvider } from './index.js';
import {
  readGenerationSse,
  usage,
  validateTools,
  type StreamingGenerationProvider,
  type ToolGenerationProvider,
} from './streaming.js';
import {
  providerHttp,
  openProviderStream,
  record,
  result,
  tokens,
  validate,
  type ProviderHttpOptions,
} from './provider-http.js';

export function createGeminiProvider(
  options: ProviderHttpOptions,
): GenerationProvider & StreamingGenerationProvider & ToolGenerationProvider {
  const send = providerHttp(options);
  const endpoint = (model: string, method: string) => {
    if (!/^[A-Za-z0-9_.-]{1,128}$/.test(model)) throw new Error('Invalid Gemini model');
    return 'https://generativelanguage.googleapis.com/v1beta/models/' + model + ':' + method;
  };
  return {
    async *stream(request, signal) {
      validate(request);
      const response = await openProviderStream(
        options,
        endpoint(request.model, 'streamGenerateContent?alt=sse'),
        (key) => ({ 'x-goog-api-key': key }),
        {
          contents: [{ role: 'user', parts: [{ text: request.prompt }] }],
          generationConfig: { maxOutputTokens: request.maxOutputTokens, candidateCount: 1 },
        },
        signal,
      );
      let final: Record<string, unknown> | undefined;
      let finished = false;
      for await (const event of readGenerationSse(response, signal)) {
        if (event.error) throw new Error('Gemini stream failed');
        if (event.usageMetadata) final = record(event.usageMetadata);
        const candidates = event.candidates ?? [];
        if (!Array.isArray(candidates) || candidates.length > 1)
          throw new Error('Invalid candidates');
        for (const candidate of candidates) {
          const item = record(candidate);
          const parts = record(item.content ?? {}).parts ?? [];
          if (!Array.isArray(parts)) throw new Error('Invalid content');
          for (const part of parts.map(record)) {
            if (part.thought !== true && typeof part.text === 'string')
              yield { type: 'text', text: part.text };
          }
          if (item.finishReason) finished = true;
        }
      }
      if (!finished || !final) throw new Error('Gemini stream incomplete');
      yield usage(
        final.promptTokenCount,
        tokens(final.candidatesTokenCount ?? 0) + tokens(final.thoughtsTokenCount ?? 0),
      );
    },
    async generateWithTools(request, tools, signal) {
      validate(request);
      validateTools(tools);
      const data = await send(
        endpoint(request.model, 'generateContent'),
        (key) => ({ 'x-goog-api-key': key }),
        {
          contents: [{ role: 'user', parts: [{ text: request.prompt }] }],
          generationConfig: { maxOutputTokens: request.maxOutputTokens, candidateCount: 1 },
          tools: [
            {
              functionDeclarations: tools.map((tool) => ({
                name: tool.name,
                description: tool.description,
                parameters: tool.inputSchema,
              })),
            },
          ],
        },
        signal,
      );
      const count = record(data.usageMetadata);
      if (!Array.isArray(data.candidates) || data.candidates.length !== 1)
        throw new Error('Invalid candidates');
      const parts = record(record(data.candidates[0]).content).parts;
      if (!Array.isArray(parts)) throw new Error('Invalid content');
      const blocks = parts.map(record);
      return {
        ...result(
          blocks
            .filter((part) => part.thought !== true && typeof part.text === 'string')
            .map((part) => part.text)
            .join(''),
          count.promptTokenCount,
          tokens(count.candidatesTokenCount ?? 0) + tokens(count.thoughtsTokenCount ?? 0),
        ),
        toolCalls: blocks
          .filter((part) => part.functionCall && part.thought !== true)
          .map((part, index) => {
            const call = record(part.functionCall);
            return {
              id: typeof call.id === 'string' ? call.id : 'call-' + index,
              name: String(call.name ?? ''),
              arguments: record(call.args ?? {}),
            };
          }),
      };
    },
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
