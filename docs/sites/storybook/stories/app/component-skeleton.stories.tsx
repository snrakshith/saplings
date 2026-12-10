import React, { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Skeleton } from '@saplings/murph-appui';
const meta = { title: 'Components/Feedback/Skeleton', component: Skeleton, tags: ['autodocs'] } satisfies Meta<typeof Skeleton>;
export default meta;
export const Example: StoryObj = { render: function Example() { return <Skeleton width={240} height={64}/>; } };
