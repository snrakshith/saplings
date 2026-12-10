import React, { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Popover, Typography } from '@saplings/murph-appui';
const meta = { title: 'Components/Overlays/Popover', component: Popover, tags: ['autodocs'] } satisfies Meta<typeof Popover>;
export default meta;
export const Example: StoryObj = { render: function Example() { return <Popover label="Details"><Typography>Project information</Typography></Popover>; } };
