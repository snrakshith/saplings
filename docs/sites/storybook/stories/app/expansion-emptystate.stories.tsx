import React, { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { EmptyState } from '@saplings/murph-appui';
const meta = { title: 'Expansion/EmptyState', component: EmptyState, tags: ['autodocs'] } satisfies Meta<typeof EmptyState>;
export default meta;
export const Example: StoryObj = { render: function Example() { return <EmptyState title="No projects" description="Create your first project." action={{label:'Create',onPress:()=>{}}}/>; } };
