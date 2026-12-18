import {
  createElement,
  forwardRef,
  type ForwardRefExoticComponent,
  type RefAttributes,
  type SVGProps,
} from 'react';
import type { IconNode } from '@saplings/uikit/core/icons';

export interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'children'> {
  size?: number | string;
  title?: string;
}
export type IconComponent = ForwardRefExoticComponent<IconProps & RefAttributes<SVGSVGElement>>;

export function createIcon(name: string, nodes: readonly IconNode[]): IconComponent {
  const Icon = forwardRef<SVGSVGElement, IconProps>(function Icon(
    { size = 24, color = 'currentColor', strokeWidth = 2, title, ...props },
    ref,
  ) {
    const labelled = Boolean(title || props['aria-label'] || props['aria-labelledby']);
    return createElement(
      'svg',
      {
        xmlns: 'http://www.w3.org/2000/svg',
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: color,
        strokeWidth,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': labelled ? undefined : true,
        role: labelled ? 'img' : undefined,
        ...props,
        ref,
      },
      title && createElement('title', null, title),
      ...nodes.map(([tag, attrs], index) => createElement(tag, { ...attrs, key: index })),
    );
  });
  Icon.displayName = `SaplingsIcon(${name})`;
  return Icon;
}
