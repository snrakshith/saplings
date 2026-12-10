export const environments = ['development', 'staging', 'production', 'test'] as const;
export type Environment = (typeof environments)[number];

export function isEnvironment(value: string): value is Environment {
  return environments.some((environment) => environment === value);
}
