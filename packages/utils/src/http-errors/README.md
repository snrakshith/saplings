# @saplings/utils/http-errors

HTTP error constructors and status-aware error handling for Node.js services.

## Usage

```ts
import createError from '@saplings/utils/http-errors';

const missing = createError(404, 'Project not found');
const denied = new createError.Forbidden('Access denied');

if (createError.isHttpError(missing)) {
  console.log(missing.statusCode, missing.expose);
}
```

Use `status` or `statusCode` for response mapping. Only expose messages when appropriate; never serialize arbitrary error properties or stacks to clients. Pass only trusted properties to the factory.

## Compatibility

The callable factory, numeric and named constructors, abstract HttpError base and error detection are preserved from the original implementation. CommonJS require and ESM default imports are supported.

## Provenance

The complete runtime source is imported from [jshttp/http-errors](https://github.com/jshttp/http-errors/tree/814207e1f69eab337d82794c8f4e552805d02047). Original MIT license and documentation are retained. Type declarations are imported from DefinitelyTyped. This package is not affiliated with the upstream maintainers.
