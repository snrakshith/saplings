# @saplings/utils/chance

Seedable pseudo-random data generation for tests, fixtures and demos.

## Usage

```ts
import Chance from '@saplings/utils/chance';

const chance = new Chance('fixture-seed');
const user = {
  name: chance.name(),
  email: chance.email({ domain: 'example.test' }),
  age: chance.integer({ min: 18, max: 80 }),
};
```

Generate repeatable fixtures, names, addresses, text, identifiers, dates, dice rolls, and selections. The original callable constructor and custom random-generator support are preserved.

## Safety and compatibility

Chance is a pseudo-random generator, not a cryptographically secure random source. Do not use it for credentials, security tokens, production payment data or real identity records. Use synthetic data only. CommonJS require and ESM default imports are supported.

## Provenance

The complete runtime source is imported from [chancejs/chancejs](https://github.com/chancejs/chancejs/tree/bd69becf18edce68e140639400d10167c7173674). Original MIT license and documentation are retained. Type declarations are imported from DefinitelyTyped. This package is not affiliated with the upstream maintainers.
