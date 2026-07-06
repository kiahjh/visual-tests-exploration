import type { Meta, StoryObj } from '@storybook/react-vite';
import { Card } from './Card';

const meta = {
  title: 'Components/Card',
  component: Card,
  tags: ['autodocs'],
  args: {
    badge: 'New',
    badgeTone: 'info',
    children: 'A tiny component package is a useful base for experimenting with screenshot diffs in CI.',
    ctaLabel: 'Open story',
    title: 'Visual testing playground',
  },
  argTypes: {
    badgeTone: {
      control: 'select',
      options: ['neutral', 'info', 'success', 'warning'],
    },
  },
} satisfies Meta<typeof Card>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const WithoutCta: Story = {
  args: {
    ctaLabel: undefined,
    title: 'Stable snapshots start small',
  },
};

export const Success: Story = {
  args: {
    badge: 'Passing',
    badgeTone: 'success',
    ctaLabel: 'View report',
    title: 'GitHub-hosted visual checks',
  },
};
