import type { Catalog } from '../../catalog.js';
import { createGenerators } from '../../generators/index.js';
import { enumeration, identifier, schema, string, text } from '../../validation/index.js';
import type { ToolDefinition } from '../../types.js';

export function frontendTools(catalog: Catalog): ToolDefinition[] {
  const generators = createGenerators(catalog);
  const nameSchema = schema({ name: text(64) }, ['name']);
  return [
    {
      name: 'generate_form',
      description: 'Preview a controlled Saplings form with local validation.',
      inputSchema: nameSchema,
      run: (args) => {
        const name = identifier(args);
        const version = catalog.get('@saplings/uikit').version;
        return {
          files: [
            {
              path: 'src/forms/' + name + '.tsx',
              content: `import React, { useState } from 'react';\nimport { SchemaForm, validateForm } from '@saplings/uikit/forms';\nexport function ProjectForm({ save }: { save: (name: string) => void }) {\n  const [values, setValues] = useState({ name: '' });\n  const errors = validateForm(values, { name: v => v.trim() ? undefined : 'Required' });\n  return <SchemaForm fields={[{ name: 'name', label: 'Name' }]} values={values} errors={errors}\n    onChange={(_name, value) => setValues({ name: value })}\n    onSubmit={event => { event.preventDefault(); if (values.name.trim()) save(values.name.trim()); }}>\n    <button>Save</button></SchemaForm>;\n}\n`,
            },
          ],
          commands: ['npm install @saplings/uikit@' + version + ' react'],
          notes: ['Repeat validation and authorization on the server.'],
        };
      },
    },
    {
      name: 'generate_component',
      description: 'Preview a reusable grid or chart component.',
      inputSchema: schema({ name: text(64), kind: enumeration('grid', 'chart') }, ['name', 'kind']),
      run: (args) => generators.component(identifier(args), string(args, 'kind')),
    },
    {
      name: 'generate_data_grid',
      description: 'Preview a reusable React data grid using the published API.',
      inputSchema: nameSchema,
      run: (args) => generators.component(identifier(args), 'grid'),
    },
    {
      name: 'generate_dashboard',
      description: 'Preview a React chart component using the published API.',
      inputSchema: nameSchema,
      run: (args) => generators.component(identifier(args), 'chart'),
    },
  ];
}
