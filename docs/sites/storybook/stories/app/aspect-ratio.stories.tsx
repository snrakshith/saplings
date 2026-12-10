import React, { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { AspectRatio, Typography } from '@saplings/murph-appui';
const meta = { title: 'Components/Layout/AspectRatio', component: AspectRatio, tags: ['autodocs'] } satisfies Meta<typeof AspectRatio>;
export default meta;
export const Example: StoryObj = { render: function Example() { return <AspectRatio ratio={16/9} style={{backgroundColor:'#ddd',width:240}}><Typography>16:9</Typography></AspectRatio>; } };
