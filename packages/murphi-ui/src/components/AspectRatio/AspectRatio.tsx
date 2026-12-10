import React from 'react';
export interface AspectRatioProps extends React.HTMLAttributes<HTMLDivElement> {
  ratio?: number;
}
export function AspectRatio({ ratio = 16 / 9, style, children, ...rest }: AspectRatioProps) {
  return (
    <div
      {...rest}
      style={{
        aspectRatio: Number.isFinite(ratio) && ratio > 0 ? ratio : 1,
        overflow: 'hidden',
        ...style,
      }}
    >
      {children}
    </div>
  );
}
