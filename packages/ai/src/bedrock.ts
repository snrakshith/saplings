import type { GenerationProvider } from './index.js';
import {
  usage,
  validateTools,
  type StreamingGenerationProvider,
  type ToolGenerationProvider,
} from './streaming.js';
import { record, result, tokens, validate } from './provider-http.js';

/** Inject an AWS SDK v3 BedrockRuntime aggregate client or compatible Converse transport. */
export interface BedrockConverse {
  converse(
    input: {
      modelId: string;
      messages: { role: 'user'; content: { text: string }[] }[];
      inferenceConfig: { maxTokens: number };
      toolConfig?: {
        tools: {
          toolSpec: {
            name: string;
            description: string;
            inputSchema: { json: Record<string, unknown> };
          };
        }[];
      };
    },
    options: { abortSignal: AbortSignal },
  ): Promise<unknown>;
  converseStream?(
    input: Parameters<BedrockConverse['converse']>[0],
    options: { abortSignal: AbortSignal },
  ): Promise<{ stream?: AsyncIterable<unknown> }>;
}
export function createBedrockProvider(
  client: BedrockConverse,
): GenerationProvider & ToolGenerationProvider & Partial<StreamingGenerationProvider> {
  const input = (request: import('./index.js').GenerationRequest) => ({
    modelId: request.model,
    messages: [{ role: 'user' as const, content: [{ text: request.prompt }] }],
    inferenceConfig: { maxTokens: request.maxOutputTokens },
  });
  const count = (value: unknown) => {
    const data = record(value);
    return {
      input:
        tokens(data.inputTokens) +
        tokens(data.cacheReadInputTokens ?? 0) +
        tokens(data.cacheWriteInputTokens ?? 0),
      output: tokens(data.outputTokens),
    };
  };
  return {
    ...(client.converseStream
      ? {
          async *stream(request: import('./index.js').GenerationRequest, signal: AbortSignal) {
            validate(request);
            signal.throwIfAborted();
            const response = await client.converseStream!(input(request), { abortSignal: signal });
            if (!response.stream) throw new Error('Missing Bedrock stream');
            let final: { input: number; output: number } | undefined;
            let stopped = false;
            for await (const value of response.stream) {
              signal.throwIfAborted();
              const event = record(value);
              if (Object.keys(event).some((key) => key.endsWith('Exception')))
                throw new Error('Bedrock stream failed');
              if (event.contentBlockDelta) {
                const delta = record(record(event.contentBlockDelta).delta);
                if (typeof delta.text === 'string')
                  yield { type: 'text' as const, text: delta.text };
              }
              if (event.messageStop) stopped = true;
              if (event.metadata) final = count(record(event.metadata).usage);
            }
            if (!stopped || !final) throw new Error('Bedrock stream incomplete');
            yield usage(final.input, final.output);
          },
        }
      : {}),
    async generateWithTools(request, tools, signal) {
      validate(request);
      validateTools(tools);
      const data = record(
        await client.converse(
          {
            ...input(request),
            toolConfig: {
              tools: tools.map((tool) => ({
                toolSpec: {
                  name: tool.name,
                  description: tool.description,
                  inputSchema: { json: tool.inputSchema },
                },
              })),
            },
          },
          { abortSignal: signal },
        ),
      );
      const content = record(record(data.output).message).content;
      if (!Array.isArray(content)) throw new Error('Invalid tool response');
      const blocks = content.map(record);
      const final = count(data.usage);
      return {
        ...result(
          blocks
            .filter((part) => typeof part.text === 'string')
            .map((part) => part.text)
            .join(''),
          final.input,
          final.output,
        ),
        toolCalls: blocks
          .filter((part) => part.toolUse)
          .map((part) => {
            const call = record(part.toolUse);
            return {
              id: String(call.toolUseId ?? ''),
              name: String(call.name ?? ''),
              arguments: record(call.input),
            };
          }),
      };
    },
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
