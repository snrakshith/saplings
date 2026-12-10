import React, { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Grid } from '@saplings/murphi-ui';
const meta = { title: 'Components/Layout/Grid', component: Grid, tags: ['autodocs'] } satisfies Meta<typeof Grid>;
export default meta;
export const Example: StoryObj = { render: function Example() { return <Grid columns={{xs:1,md:3}}><div>One</div><div>Two</div><div>Three</div></Grid>; } };
