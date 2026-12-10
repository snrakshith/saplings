import React, { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { FileInput } from '@saplings/murph-appui';
const meta = { title: 'Components/Forms/FileInput', component: FileInput, tags: ['autodocs'] } satisfies Meta<typeof FileInput>;
export default meta;
export const Example: StoryObj = { render: function Example() { const [name,setName]=useState('');return <FileInput label={name||'Select file (fixture)'} pickFiles={async()=>[{name:'example.txt',uri:'file:///example.txt'}]} onChange={files=>setName(files[0]?.name??'')}/>; } };
