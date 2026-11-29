import type { Meta, StoryObj } from '@storybook/react-vite';
import * as icons from '@saplings/icons-web';
import type { IconComponent } from '@saplings/icons-web';
import { IconGallery, iconMetadata } from '../shared/IconGallery.js';

const components: Record<string, IconComponent> = icons;
const catalog = iconMetadata(components);
const meta = {
  title: 'Foundations/Icons',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'Browse the complete shared catalog rendered with @saplings/icons-web. Use the per-icon paths shown below for focused imports. Icons are decorative by default; provide a label or title when they convey meaning.',
      },
    },
  },
  args: { size: 24, color: 'currentColor', strokeWidth: 2 },
  argTypes: {
    size: { control: { type: 'range', min: 12, max: 64, step: 1 } },
    color: { control: 'color' },
    strokeWidth: { control: { type: 'range', min: 0.5, max: 4, step: 0.5 } },
  },
  render: (args, context) => (
    <IconGallery
      icons={catalog}
      packageName="@saplings/icons-web"
      globals={context.globals}
      renderIcon={(name) => {
        const Icon = components[name];
        return <Icon {...args} />;
      }}
    />
  ),
} satisfies Meta<{ size: number; color: string; strokeWidth: number }>;
export default meta;
export const Catalog: StoryObj<typeof meta> = {};
