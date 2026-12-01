import type { GenerationProvider } from './index.js';
import { record, result, tokens, validate } from './provider-http.js';

/** Inject an AWS SDK v3 BedrockRuntime aggregate client or compatible Converse transport. */
export interface BedrockConverse {
  converse(
    input: {
      modelId: string;
      messages: { role: 'user'; content: { text: string }[] }[];
      inferenceConfig: { maxTokens: number };
    },
    options: { abortSignal: AbortSignal },
  ): Promise<unknown>;
}
export function createBedrockProvider(client: BedrockConverse): GenerationProvider {
  return {
    async generate(request, signal) {
      validate(request);
      signal.throwIfAborted();
      const data = record(
        await client.converse(
          {
            modelId: request.model,
            messages: [{ role: 'user', content: [{ text: request.prompt }] }],
            inferenceConfig: { maxTokens: request.maxOutputTokens },
          },
          { abortSignal: signal },
        ),
      );
      const usage = record(data.usage);
      const content = record(record(data.output).message).content;
      if (!Array.isArray(content)) throw new Error('Invalid generation content');
      return result(
        content
          .map(record)
          .filter((part) => typeof part.text === 'string')
          .map((part) => part.text)
          .join(''),
        tokens(usage.inputTokens) +
          tokens(usage.cacheReadInputTokens ?? 0) +
          tokens(usage.cacheWriteInputTokens ?? 0),
        usage.outputTokens,
      );
    },
  };
}
