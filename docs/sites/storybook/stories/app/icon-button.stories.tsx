import React, { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { IconButton } from '@saplings/murph-appui';
const meta = { title: 'Components/Forms/IconButton', component: IconButton, tags: ['autodocs'] } satisfies Meta<typeof IconButton>;
export default meta;
export const Example: StoryObj = { render: function Example() { return <IconButton label="Add item">+</IconButton>; } };
