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
  provider: GenerationProvider;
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

  async function generate(
    request: GenerationRequest,
    signal?: AbortSignal,
  ): Promise<GenerationResult> {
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
    const reserve = new TextEncoder().encode(input.prompt).byteLength + input.maxOutputTokens;
    if (!Number.isSafeInteger(reserve)) throw new Error('Invalid budget reservation');
    const reservation = await options.budget.reserve(input.tenantId, reserve);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error('Generation timed out')), timeoutMs);
    const combined = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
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
      clearTimeout(timer);
    }
  }
  return {
    generate,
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
