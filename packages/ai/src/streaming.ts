import type { GenerationRequest, GenerationResult } from './index.js';
import { record, tokens } from './provider-http.js';

export type GenerationStreamEvent =
  { type: 'text'; text: string } | { type: 'usage'; inputTokens: number; outputTokens: number };
export interface StreamingGenerationProvider {
  stream(request: GenerationRequest, signal: AbortSignal): AsyncIterable<GenerationStreamEvent>;
}

/** Bounded SSE decoding; cancel the body on an early return or parse failure. */
export async function* readGenerationSse(
  response: Response,
  signal: AbortSignal,
  maxBytes = 4194304,
): AsyncGenerator<Record<string, unknown>> {
  if (
    !response.ok ||
    !response.body ||
    !response.headers.get('content-type')?.includes('text/event-stream')
  ) {
    await response.body?.cancel().catch(() => undefined);
    throw new Error('Invalid generation stream response');
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let buffer = '';
  let size = 0;
  let data: string[] = [];
  const abort = () => void reader.cancel().catch(() => undefined);
  signal.addEventListener('abort', abort, { once: true });
  try {
    for (;;) {
      signal.throwIfAborted();
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > maxBytes) throw new Error('Generation stream exceeds byte budget');
      buffer += decoder.decode(chunk.value, { stream: true });
      for (let end = buffer.indexOf('\n'); end >= 0; end = buffer.indexOf('\n')) {
        const line = buffer.slice(0, end).replace(/\r$/, '');
        buffer = buffer.slice(end + 1);
        if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
        if (!line && data.length) {
          const value = data.join('\n');
          data = [];
          if (value === '[DONE]') return;
          yield record(JSON.parse(value));
        }
      }
    }
    if (buffer || data.length || decoder.decode()) throw new Error('Truncated generation stream');
  } finally {
    signal.removeEventListener('abort', abort);
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

export interface ToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}
export interface ToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}
export interface ToolGenerationResult extends GenerationResult {
  toolCalls: ToolCall[];
}
export interface ToolGenerationProvider {
  generateWithTools(
    request: GenerationRequest,
    tools: readonly ToolDefinition[],
    signal: AbortSignal,
  ): Promise<ToolGenerationResult>;
}

export function validateTools(tools: readonly ToolDefinition[]) {
  if (!Array.isArray(tools) || !tools.length || tools.length > 32)
    throw new Error('Invalid tool definitions');
  const names = new Set<string>();
  for (const tool of tools) {
    if (
      !/^[A-Za-z_][A-Za-z0-9_-]{0,63}$/.test(tool.name) ||
      names.has(tool.name) ||
      typeof tool.description !== 'string' ||
      tool.description.length > 1000 ||
      tool.inputSchema?.type !== 'object' ||
      new TextEncoder().encode(JSON.stringify(tool.inputSchema)).byteLength > 16384
    )
      throw new Error('Invalid tool definition');
    names.add(tool.name);
  }
  return names;
}
export function validateToolCalls(calls: ToolCall[], tools: readonly ToolDefinition[]) {
  const names = validateTools(tools);
  if (!Array.isArray(calls) || calls.length > 32) throw new Error('Invalid tool calls');
  const ids = new Set<string>();
  for (const call of calls) {
    if (
      typeof call.id !== 'string' ||
      !call.id ||
      call.id.length > 200 ||
      ids.has(call.id) ||
      !names.has(call.name) ||
      !call.arguments ||
      typeof call.arguments !== 'object' ||
      Array.isArray(call.arguments) ||
      new TextEncoder().encode(JSON.stringify(call.arguments)).byteLength > 32768
    )
      throw new Error('Invalid tool call');
    ids.add(call.id);
  }
}
export function usage(input: unknown, output: unknown): GenerationStreamEvent {
  return { type: 'usage', inputTokens: tokens(input), outputTokens: tokens(output) };
}
