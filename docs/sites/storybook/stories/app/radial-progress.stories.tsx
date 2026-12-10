import React, { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { RadialProgress } from '@saplings/murph-appui';
const meta = { title: 'Components/Feedback/RadialProgress', component: RadialProgress, tags: ['autodocs'] } satisfies Meta<typeof RadialProgress>;
export default meta;
export const Example: StoryObj = { render: function Example() { return <RadialProgress value={65}/>; } };
