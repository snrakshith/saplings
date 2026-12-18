import {
  createElement,
  forwardRef,
  type ForwardRefExoticComponent,
  type RefAttributes,
} from 'react';
import {
  Svg,
  Circle,
  Ellipse,
  Line,
  Path,
  Polygon,
  Polyline,
  Rect,
  type SvgProps,
} from 'react-native-svg';
import type { IconNode } from '@saplings/uikit/core/icons';

export interface IconProps extends Omit<SvgProps, 'children'> {
  size?: number | string;
  title?: string;
}
export type IconComponent = ForwardRefExoticComponent<IconProps & RefAttributes<Svg>>;
const elements = {
  circle: Circle,
  ellipse: Ellipse,
  line: Line,
  path: Path,
  polygon: Polygon,
  polyline: Polyline,
  rect: Rect,
};

export function createIcon(name: string, nodes: readonly IconNode[]): IconComponent {
  const Icon = forwardRef<Svg, IconProps>(function Icon(
    { size = 24, color = 'currentColor', strokeWidth = 2, title, ...props },
    ref,
  ) {
    const label = props.accessibilityLabel ?? title;
    return createElement(
      Svg,
      {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: color,
        strokeWidth,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        accessible: Boolean(label),
        accessibilityRole: label ? 'image' : undefined,
        accessibilityLabel: label,
        ...props,
        ref,
      },
      ...nodes.map(([tag, attrs], index) =>
        createElement(elements[tag] as any, { ...attrs, key: index }),
      ),
    );
  });
  Icon.displayName = `SaplingsIcon(${name})`;
  return Icon;
}
