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

/** Anthropic Messages API: text generation and actual token usage; no automatic retries. */
export function createAnthropicProvider(
  options: ProviderHttpOptions,
): GenerationProvider & StreamingGenerationProvider & ToolGenerationProvider {
  const send = providerHttp(options);
  return {
    async *stream(request, signal) {
      validate(request);
      const response = await openProviderStream(
        options,
        'https://api.anthropic.com/v1/messages',
        (key) => ({ 'x-api-key': key, 'anthropic-version': '2023-06-01' }),
        {
          model: request.model,
          max_tokens: request.maxOutputTokens,
          stream: true,
          messages: [{ role: 'user', content: request.prompt }],
        },
        signal,
      );
      let input: number | undefined;
      let output: number | undefined;
      let stopped = false;
      for await (const event of readGenerationSse(response, signal)) {
        if (event.type === 'error') throw new Error('Anthropic stream failed');
        if (event.type === 'message_start') {
          const count = record(record(event.message).usage);
          input =
            tokens(count.input_tokens) +
            tokens(count.cache_creation_input_tokens ?? 0) +
            tokens(count.cache_read_input_tokens ?? 0);
        }
        if (event.type === 'content_block_delta') {
          const delta = record(event.delta);
          if (delta.type === 'text_delta' && typeof delta.text === 'string')
            yield { type: 'text', text: delta.text };
        }
        if (event.type === 'message_delta') output = tokens(record(event.usage).output_tokens);
        if (event.type === 'message_stop') {
          stopped = true;
          break;
        }
      }
      if (!stopped) throw new Error('Anthropic stream incomplete');
      yield usage(input, output);
    },
    async generateWithTools(request, tools, signal) {
      validate(request);
      validateTools(tools);
      const data = await send(
        'https://api.anthropic.com/v1/messages',
        (key) => ({ 'x-api-key': key, 'anthropic-version': '2023-06-01' }),
        {
          model: request.model,
          max_tokens: request.maxOutputTokens,
          messages: [{ role: 'user', content: request.prompt }],
          tools: tools.map((tool) => ({
            name: tool.name,
            description: tool.description,
            input_schema: tool.inputSchema,
          })),
        },
        signal,
      );
      if (!Array.isArray(data.content)) throw new Error('Invalid tool response');
      const blocks = data.content.map(record);
      const count = record(data.usage);
      return {
        ...result(
          blocks
            .filter((block) => block.type === 'text')
            .map((block) => String(block.text))
            .join(''),
          tokens(count.input_tokens) +
            tokens(count.cache_creation_input_tokens ?? 0) +
            tokens(count.cache_read_input_tokens ?? 0),
          count.output_tokens,
        ),
        toolCalls: blocks
          .filter((block) => block.type === 'tool_use')
          .map((block) => ({
            id: String(block.id ?? ''),
            name: String(block.name ?? ''),
            arguments: record(block.input),
          })),
      };
    },
    async generate(request, signal) {
      validate(request);
      const data = await send(
        'https://api.anthropic.com/v1/messages',
        (key) => ({ 'x-api-key': key, 'anthropic-version': '2023-06-01' }),
        {
          model: request.model,
          max_tokens: request.maxOutputTokens,
          messages: [{ role: 'user', content: request.prompt }],
        },
        signal,
      );
      if (!Array.isArray(data.content)) throw new Error('Invalid generation content');
      const usage = record(data.usage);
      const parts = data.content.map(record).filter((part) => part.type === 'text');
      if (parts.some((part) => typeof part.text !== 'string'))
        throw new Error('Invalid generation text');
      return result(
        parts.map((part) => part.text).join(''),
        tokens(usage.input_tokens) +
          tokens(usage.cache_creation_input_tokens ?? 0) +
          tokens(usage.cache_read_input_tokens ?? 0),
        usage.output_tokens,
      );
    },
  };
}
