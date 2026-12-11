import React from 'react';
import { View, type ViewProps } from 'react-native';
export interface AspectRatioProps extends ViewProps {
  ratio?: number;
}
export function AspectRatio({ ratio = 16 / 9, style, children, ...rest }: AspectRatioProps) {
  return (
    <View
      {...rest}
      style={[
        { aspectRatio: Number.isFinite(ratio) && ratio > 0 ? ratio : 1, overflow: 'hidden' },
        style,
      ]}
    >
      {children}
    </View>
  );
}
