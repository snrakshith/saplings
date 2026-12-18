import { test, expect, vi } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('../packages/icons-native/node_modules/react-native-svg', () => {
  const shape = (tag) => (props) => createElement(tag, props);
  return {
    Svg: shape('svg'),
    Circle: shape('circle'),
    Ellipse: shape('ellipse'),
    Line: shape('line'),
    Path: shape('path'),
    Polygon: shape('polygon'),
    Polyline: shape('polyline'),
    Rect: shape('rect'),
  };
});

test('all 600 UIKit definitions retain their geometry and matching web and native components', async () => {
  const definitions = JSON.parse(readFileSync('packages/uikit/src/core/icons/icons.json'));
  const [geometry, web, native] = await Promise.all([
    import('@saplings/uikit/core/icons'),
    import('../packages/icons-web/dist/index.js'),
    import('../packages/icons-native/dist/index.js'),
  ]);
  const entries = Object.entries(definitions);
  expect(entries).toHaveLength(600);
  for (const [name, nodes] of entries) {
    let component = name
      .split('-')
      .map((part) => part[0].toUpperCase() + part.slice(1))
      .join('');
    if (/^\d/.test(component)) component = `Icon${component}`;
    expect(geometry[component], name).toEqual(nodes);
    expect(web[component], name).toBeDefined();
    expect(native[component], name).toBeDefined();
    expect(nodes.length, name).toBeGreaterThan(0);
  }
});

test('UIKit owns the icon catalog and publishes individual geometry entry points', async () => {
  expect(existsSync(join('packages', 'icons-core'))).toBe(false);
  const manifest = JSON.parse(readFileSync('packages/uikit/package.json'));
  expect(manifest.exports['./core/icons/*'].import).toBe('./dist/core/icons/definitions/*.js');
  const { House } = await import('@saplings/uikit/core/icons');
  const { default: house } = await import('@saplings/uikit/core/icons/house');
  expect(house).toBe(House);
  expect(existsSync('packages/uikit/docs/modules/core/icons/LUCIDE-LICENSE')).toBe(true);
});

test('web icons render their geometry, forwarded styling and accessible labels', async () => {
  const { House } = await import('../packages/icons-web/dist/icons/house.js');
  const decorative = renderToStaticMarkup(
    createElement(House, { size: 32, color: 'red', strokeWidth: 1.5 }),
  );
  expect(decorative).toContain('aria-hidden="true"');
  expect(decorative).toContain('width="32"');
  expect(decorative).toContain('stroke="red"');
  expect(decorative).toContain('stroke-width="1.5"');
  expect(decorative).toContain('<path');
  const labelled = renderToStaticMarkup(createElement(House, { title: 'Home' }));
  expect(labelled).toContain('<title>Home</title>');
  expect(labelled).toContain('role="img"');
  expect(labelled).not.toContain('aria-hidden="true"');
});

test('native components use matching geometry and accessibility props', async () => {
  const { House } = await import('../packages/icons-native/dist/icons/house.js');
  const markup = renderToStaticMarkup(
    createElement(House, { size: 30, color: '#123456', title: 'Home' }),
  );
  expect(markup).toContain('width="30"');
  expect(markup).toContain('stroke="#123456"');
  expect(markup).toContain('accessibilityLabel="Home"');
  expect(markup).toContain('<path');
});

test('storybook catalog covers all web and native icon names and import paths', async () => {
  const { iconMetadata } = await import('../docs/sites/storybook/stories/shared/IconGallery.tsx');
  const definitions = JSON.parse(readFileSync('packages/uikit/src/core/icons/icons.json'));
  for (const platform of ['web', 'native']) {
    const icons = await import(`../packages/icons-${platform}/dist/index.js`);
    const catalog = iconMetadata(icons);
    expect(catalog).toHaveLength(600);
    expect(new Set(catalog.map((entry) => entry.slug))).toEqual(new Set(Object.keys(definitions)));
    expect(catalog.find((entry) => entry.slug === 'house')?.componentName).toBe('House');
  }
});
