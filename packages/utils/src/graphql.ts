import {
  graphql,
  printSchema,
  parse,
  visit,
  validate,
  specifiedRules,
  type GraphQLSchema,
} from 'graphql';

export interface GraphQLActor {
  tenantId: string;
  actorId: string;
  roles?: string[];
  permissions?: string[];
  attributes?: Record<string, string | number | boolean>;
  correlationId?: string;
  impersonatorId?: string;
}

export interface GraphQLExecutor {
  schema: string;
  execute(
    ctx: GraphQLActor,
    input: { query: string; variables: Record<string, unknown>; operationName?: string },
  ): Promise<unknown>;
}

export function graphqlExecutor(
  schema: GraphQLSchema,
  maxDepth = 10,
  maxNodes = 250,
): GraphQLExecutor {
  if (
    !Number.isSafeInteger(maxDepth) ||
    maxDepth < 1 ||
    maxDepth > 100 ||
    !Number.isSafeInteger(maxNodes) ||
    maxNodes < 1 ||
    maxNodes > 2000
  )
    throw Error('Invalid GraphQL complexity limits');
  return {
    schema: printSchema(schema),
    async execute(ctx, input) {
      if (
        !ctx.tenantId ||
        !ctx.actorId ||
        typeof input.query !== 'string' ||
        Buffer.byteLength(input.query) > 65536
      )
        throw Error('Invalid GraphQL request');
      const doc = parse(input.query, { maxTokens: 2000 });
      let depth = 0,
        nodes = 0;
      visit(doc, {
        Field: {
          enter() {
            if (++depth > maxDepth || ++nodes > maxNodes) throw Error('GraphQL complexity limit');
          },
          leave() {
            depth--;
          },
        },
        FragmentSpread() {
          throw Error('Fragments not enabled in bounded executor');
        },
        InlineFragment() {
          throw Error('Fragments not enabled in bounded executor');
        },
      });
      const errors = validate(schema, doc, specifiedRules);
      if (errors.length) return { errors: errors.map(() => ({ message: 'Invalid operation' })) };
      const r = await graphql({
        schema,
        source: input.query,
        variableValues: input.variables,
        operationName: input.operationName,
        contextValue: ctx,
      });
      return {
        data: r.data,
        errors: r.errors?.map(() => ({ message: 'GraphQL operation failed' })),
      };
    },
  };
}
