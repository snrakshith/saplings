# @saplings/forms

Controlled schema-driven string fields with application-owned validation.

## Install

```bash
npm install @saplings/forms react
```

## Quick start

```tsx
import { SchemaForm, validateForm } from '@saplings/forms';

const values = { email: '' };
const errors = validateForm(values, { email: (v) => v.includes('@') ? undefined : 'Enter an email' });
const view = <SchemaForm fields={[{ name: 'email', label: 'Email', type: 'email' }]}
  values={values} errors={errors} onChange={(name, value) => console.log(name, value)}
  onSubmit={(event) => event.preventDefault()}><button>Save</button></SchemaForm>;
```

## API and operational notes

Fields are controlled; supply state, synchronous validation and submission handling. Errors are associated with fields for assistive technology. Server-side validation remains required. Multi-step forms, nested data and asynchronous validation are not implemented.

## Validation

Run the workspace build and `pnpm test` after making changes. Confirm application-specific behavior and accessibility in the consuming environment.
