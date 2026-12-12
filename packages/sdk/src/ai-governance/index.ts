import type { ActorContext } from '../types.js';
import { AuditService } from '../audit/audit.js';
import { integer, scope, text } from '../runtime/primitives.js';
export interface ModelRequest {
  model: string;
  promptVersion: string;
  input: string;
  maxOutputTokens: number;
}
export interface ModelResult {
  text: string;
  inputTokens: number;
  outputTokens: number;
}
/** Structurally compatible with createGenerationClient from @saplings/ai. Host configures budget, model allowlist, provider and deadlines there. */
export interface GenerationClient {
  generate(
    request: { tenantId: string; model: string; prompt: string; maxOutputTokens: number },
    signal?: AbortSignal,
  ): Promise<ModelResult>;
}
export interface Guardrails {
  allowInput(ctx: ActorContext, request: Readonly<ModelRequest>): Promise<boolean>;
  allowOutput(ctx: ActorContext, result: Readonly<ModelResult>): Promise<boolean>;
}
/** Policy layer, not a second provider registry. Never log prompt or generated content. */
export class ModelGateway {
  constructor(
    private readonly client: GenerationClient,
    private readonly guards: Guardrails,
    private readonly audit: AuditService,
    private readonly authorize: (ctx: ActorContext, permission: string) => Promise<void>,
    private readonly maxTokens = 2048,
  ) {}
  async generate(ctx: ActorContext, request: ModelRequest, signal?: AbortSignal) {
    scope(ctx);
    await this.authorize(ctx, 'ai:generate');
    text(request.model, 'model', 200);
    text(request.promptVersion, 'prompt version', 100);
    integer(request.maxOutputTokens, 'output tokens', 1, this.maxTokens);
    if (typeof request.input !== 'string' || Buffer.byteLength(request.input) > 65536)
      throw Error('Invalid prompt');
    const safe = Object.freeze({ ...request });
    if (!(await this.guards.allowInput(ctx, safe))) {
      await this.audit.record(ctx, 'ai.input.denied', 'ai', undefined, {
        model: safe.model,
        promptVersion: safe.promptVersion,
      });
      throw Error('Input blocked by policy');
    }
    const result = Object.freeze(
      await this.client.generate(
        {
          tenantId: ctx.tenantId,
          model: safe.model,
          prompt: safe.input,
          maxOutputTokens: safe.maxOutputTokens,
        },
        signal,
      ),
    );
    integer(result.inputTokens, 'input tokens');
    integer(result.outputTokens, 'output tokens', 0, safe.maxOutputTokens);
    if (typeof result.text !== 'string') throw Error('Invalid model output');
    const allowed = await this.guards.allowOutput(ctx, result);
    await this.audit.record(ctx, allowed ? 'ai.generated' : 'ai.output.denied', 'ai', undefined, {
      model: safe.model,
      promptVersion: safe.promptVersion,
      inputTokens: result.inputTokens,
      outputTokens: result.outputTokens,
    });
    if (!allowed) throw Error('Output blocked by policy');
    return result;
  }
}

export interface GenerationProviderConfig {
  provider: {
    generate(
      request: { tenantId: string; model: string; prompt: string; maxOutputTokens: number },
      signal: AbortSignal,
    ): Promise<ModelResult>;
  };
  budget: {
    reserve(tenantId: string, tokens: number): Promise<string>;
    settle(reservation: string, usage: ModelResult): Promise<void>;
  };
  authorize(tenantId: string, model: string): boolean | Promise<boolean>;
  models: readonly string[];
  maxPromptBytes?: number;
  maxOutputTokens?: number;
  timeoutMs?: number;
}
/** Pass @saplings/ai createGenerationClient and an existing Bedrock/OpenAI/etc provider.
 * No second model registry or provider implementation is introduced.
 */
export function configureModelGateway(
  createClient: (options: GenerationProviderConfig) => GenerationClient,
  options: GenerationProviderConfig,
  guards: Guardrails,
  audit: AuditService,
  authorize: (ctx: ActorContext, permission: string) => Promise<void>,
) {
  return new ModelGateway(
    createClient(options),
    guards,
    audit,
    authorize,
    options.maxOutputTokens ?? 2048,
  );
}
