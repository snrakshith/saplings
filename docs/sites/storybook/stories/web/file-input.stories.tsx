import React, { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { FileInput } from '@saplings/murphi-ui';
const meta = { title: 'Components/Forms/FileInput', component: FileInput, tags: ['autodocs'] } satisfies Meta<typeof FileInput>;
export default meta;
export const Example: StoryObj = { render: function Example() { const [names,setNames]=useState('');return <><FileInput label="Upload" multiple onChange={files=>setNames(files.map(f=>f.name).join(', '))}/><p>{names}</p></>; } };
