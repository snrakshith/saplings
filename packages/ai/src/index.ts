import {
  validateTools,
  validateToolCalls,
  type GenerationStreamEvent,
  type StreamingGenerationProvider,
  type ToolDefinition,
  type ToolGenerationProvider,
} from './streaming.js';

export interface GenerationRequest {
  tenantId: string;
  model: string;
  prompt: string;
  maxOutputTokens: number;
}

export interface GenerationResult {
  text: string;
  inputTokens: number;
  outputTokens: number;
}

export interface GenerationProvider {
  generate(request: GenerationRequest, signal: AbortSignal): Promise<GenerationResult>;
}

export interface GenerationBudget {
  /** Atomically reserve capacity before calling a billable provider. */
  reserve(tenantId: string, tokens: number): Promise<string>;
  /** Reconcile actual usage. Must be idempotent for a reservation ID. */
  settle(reservation: string, usage: GenerationResult): Promise<void>;
}

export interface GenerationOptions {
  provider: GenerationProvider & Partial<StreamingGenerationProvider & ToolGenerationProvider>;
  budget: GenerationBudget;
  authorize(tenantId: string, model: string): boolean | Promise<boolean>;
  models: readonly string[];
  maxPromptBytes?: number;
  maxOutputTokens?: number;
  timeoutMs?: number;
}

export function createGenerationClient(options: GenerationOptions) {
  const models = new Set(options.models);
  const maxPromptBytes = options.maxPromptBytes ?? 65536;
  const maxOutputTokens = options.maxOutputTokens ?? 4096;
  const timeoutMs = options.timeoutMs ?? 30000;
  for (const limit of [maxPromptBytes, maxOutputTokens, timeoutMs])
    if (!Number.isSafeInteger(limit) || limit < 1) throw new Error('Invalid generation limit');
  if (!models.size || timeoutMs > 300000) throw new Error('Invalid generation settings');

  async function prepare(request: GenerationRequest, signal?: AbortSignal, extraBytes = 0) {
    signal?.throwIfAborted();
    if (
      !request.tenantId ||
      !models.has(request.model) ||
      typeof request.prompt !== 'string' ||
      new TextEncoder().encode(request.prompt).byteLength > maxPromptBytes ||
      !Number.isSafeInteger(request.maxOutputTokens) ||
      request.maxOutputTokens < 1 ||
      request.maxOutputTokens > maxOutputTokens
    )
      throw new Error('Invalid generation request');
    const input = { ...request };
    if (!(await options.authorize(input.tenantId, input.model)))
      throw new Error('Generation denied');
    signal?.throwIfAborted();
    // Reserve a conservative byte-based input bound plus requested output capacity.
    const reserve =
      new TextEncoder().encode(input.prompt).byteLength + input.maxOutputTokens + extraBytes;
    if (!Number.isSafeInteger(reserve)) throw new Error('Invalid budget reservation');
    const reservation = await options.budget.reserve(input.tenantId, reserve);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error('Generation timed out')), timeoutMs);
    const combined = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
    return {
      input,
      reservation,
      combined,
      finish: () => {
        clearTimeout(timer);
        controller.abort();
      },
    };
  }
  async function generate(
    request: GenerationRequest,
    signal?: AbortSignal,
  ): Promise<GenerationResult> {
    const { input, reservation, combined, finish } = await prepare(request, signal);
    try {
      combined.throwIfAborted();
      const result = await options.provider.generate(input, combined);
      if (
        typeof result.text !== 'string' ||
        !Number.isSafeInteger(result.inputTokens) ||
        result.inputTokens < 0 ||
        !Number.isSafeInteger(result.outputTokens) ||
        result.outputTokens < 0
      )
        throw new Error('Invalid provider usage');
      // Never automatically release an ambiguous reservation after a provider call.
      await options.budget.settle(reservation, result);
      if (result.outputTokens > input.maxOutputTokens) throw new Error('Output limit exceeded');
      combined.throwIfAborted();
      return result;
    } finally {
      finish();
    }
  }
  return {
    generate,
    async *stream(
      request: GenerationRequest,
      signal?: AbortSignal,
    ): AsyncGenerator<GenerationStreamEvent> {
      if (!options.provider.stream) throw new Error('Provider streaming unavailable');
      const { input, reservation, combined, finish } = await prepare(request, signal);
      let text = '';
      let usage: Extract<GenerationStreamEvent, { type: 'usage' }> | undefined;
      try {
        for await (const event of options.provider.stream(input, combined)) {
          combined.throwIfAborted();
          if (usage) throw new Error('Unexpected event after final usage');
          if (event.type === 'text') {
            if (typeof event.text !== 'string') throw new Error('Invalid text delta');
            text += event.text;
            if (new TextEncoder().encode(text).byteLength > 4194304)
              throw new Error('Output byte limit exceeded');
            yield event;
          } else if (event.type === 'usage') {
            if (
              !Number.isSafeInteger(event.inputTokens) ||
              event.inputTokens < 0 ||
              !Number.isSafeInteger(event.outputTokens) ||
              event.outputTokens < 0
            )
              throw new Error('Invalid provider usage');
            usage = event;
          } else throw new Error('Unknown generation event');
        }
        if (!usage) throw new Error('Stream ended without final usage');
        await options.budget.settle(reservation, {
          text,
          inputTokens: usage.inputTokens,
          outputTokens: usage.outputTokens,
        });
        if (usage.outputTokens > input.maxOutputTokens) throw new Error('Output limit exceeded');
        combined.throwIfAborted();
        yield usage;
      } finally {
        finish();
      }
    },
    async generateWithTools(
      request: GenerationRequest,
      tools: readonly ToolDefinition[],
      signal?: AbortSignal,
    ) {
      if (!options.provider.generateWithTools) throw new Error('Provider tools unavailable');
      validateTools(tools);
      const safeTools = structuredClone(tools);
      const bytes = new TextEncoder().encode(JSON.stringify(safeTools)).byteLength;
      if (bytes > maxPromptBytes) throw new Error('Tool definitions exceed input budget');
      const { input, reservation, combined, finish } = await prepare(request, signal, bytes);
      try {
        const result = await options.provider.generateWithTools(input, safeTools, combined);
        if (
          typeof result.text !== 'string' ||
          !Number.isSafeInteger(result.inputTokens) ||
          result.inputTokens < 0 ||
          !Number.isSafeInteger(result.outputTokens) ||
          result.outputTokens < 0
        )
          throw new Error('Invalid provider usage');
        await options.budget.settle(reservation, result);
        validateToolCalls(result.toolCalls, safeTools);
        if (result.outputTokens > input.maxOutputTokens) throw new Error('Output limit exceeded');
        combined.throwIfAborted();
        return result;
      } finally {
        finish();
      }
    },
    async generateStructured<T>(
      request: GenerationRequest,
      parse: (value: unknown) => T,
      signal?: AbortSignal,
    ): Promise<{ value: T; usage: GenerationResult }> {
      const usage = await generate(request, signal);
      signal?.throwIfAborted();
      const raw: unknown = JSON.parse(usage.text);
      const value = parse(raw);
      return { value, usage };
    },
  };
}

export * from './openai.js';

export * from './anthropic.js';
export * from './gemini.js';
export * from './bedrock.js';

export * from './streaming.js';
export * from './cost.js';
