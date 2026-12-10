import React, { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { ScrollToTop } from '@saplings/murphi-ui';
const meta = { title: 'Components/Navigation/ScrollToTop', component: ScrollToTop, tags: ['autodocs'] } satisfies Meta<typeof ScrollToTop>;
export default meta;
export const Example: StoryObj = { render: function Example() { return <div style={{height:1000}}>Scroll this page<ScrollToTop threshold={20}/></div>; } };
