import React, { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { FormControl } from '@saplings/murphi-ui';
const meta = { title: 'Components/Forms/FormControl', component: FormControl, tags: ['autodocs'] } satisfies Meta<typeof FormControl>;
export default meta;
export const Example: StoryObj = { render: function Example() { return <FormControl label="Email" error="Required">{field=><input {...field}/>}</FormControl>; } };
