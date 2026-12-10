import React, { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Stepper } from '@saplings/murph-appui';
const meta = { title: 'Components/Navigation/Stepper', component: Stepper, tags: ['autodocs'] } satisfies Meta<typeof Stepper>;
export default meta;
export const Example: StoryObj = { render: function Example() { const [step,setStep]=useState(0);return <Stepper steps={['Account','Review','Finish']} activeStep={step} onChange={setStep}/>; } };
