import React, { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Menu } from '@saplings/murph-appui';
const meta = { title: 'Components/Overlays/Menu', component: Menu, tags: ['autodocs'] } satisfies Meta<typeof Menu>;
export default meta;
export const Example: StoryObj = { render: function Example() { return <Menu label="Actions" items={[{id:'edit',label:'Edit',onSelect:()=>{}},{id:'delete',label:'Delete',disabled:true,onSelect:()=>{}}]}/>; } };
