import React, { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Grid, Typography } from '@saplings/murph-appui';
const meta = { title: 'Components/Layout/Grid', component: Grid, tags: ['autodocs'] } satisfies Meta<typeof Grid>;
export default meta;
export const Example: StoryObj = { render: function Example() { return <Grid columns={2}><Typography>One</Typography><Typography>Two</Typography></Grid>; } };
