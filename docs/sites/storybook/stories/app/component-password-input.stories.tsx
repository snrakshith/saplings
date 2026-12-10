import React, { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { PasswordInput } from '@saplings/murph-appui';
const meta = { title: 'Components/Forms/PasswordInput', component: PasswordInput, tags: ['autodocs'] } satisfies Meta<typeof PasswordInput>;
export default meta;
export const Example: StoryObj = { render: function Example() { return <PasswordInput label="Password" defaultValue="example"/>; } };
