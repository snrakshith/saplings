import React, { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { ScrollToTop } from '@saplings/murph-appui';
import { ScrollView, Text } from 'react-native';

const meta = {
  title: 'Components/Navigation/ScrollToTop',
  component: ScrollToTop,
  tags: ['autodocs'],
} satisfies Meta<typeof ScrollToTop>;
export default meta;

export const Example: StoryObj = {
  render: function Example() {
    const [offset, setOffset] = useState(0);
    const ref = React.useRef<React.ComponentRef<typeof ScrollView>>(null);
    return (
      <>
        <ScrollView
          ref={ref}
          style={{ height: 240 }}
          onScroll={(event) => setOffset(event.nativeEvent.contentOffset.y)}
          scrollEventThrottle={16}
        >
          <Text style={{ height: 1000 }}>Scroll down</Text>
        </ScrollView>
        <ScrollToTop
          offset={offset}
          threshold={20}
          onScrollToTop={() => ref.current?.scrollTo({ y: 0, animated: true })}
        />
      </>
    );
  },
};
