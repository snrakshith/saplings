import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { createTheme, cssVariables, textContrast } from '@saplings/ui-core';
import type { ColorMode } from '@saplings/types/ui';
import { download } from '../api.js';

export function BrandingStudio() {
  const [mode, setMode] = useState<ColorMode>('light');
  const [primary, setPrimary] = useState('#166534');
  const [secondary, setSecondary] = useState('#4338ca');
  const [radius, setRadius] = useState(8);
  const overrides = { primary, secondary, radius };
  const theme = createTheme(mode, overrides);
  const contrast = textContrast('#ffffff', theme.colors.primary[500]);
  return (
    <details className="panel">
      <summary>Branding studio</summary>
      <p>
        Preview shared web/native design tokens locally. Export does not change deployed themes.
      </p>
      <div className="fields">
        <label className="field">
          Color mode
          <select
            value={mode}
            onChange={(event) => setMode(event.target.value === 'dark' ? 'dark' : 'light')}
          >
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </label>
        <label className="field">
          Primary color
          <input
            type="color"
            value={primary}
            onChange={(event) => setPrimary(event.target.value)}
          />
        </label>
        <label className="field">
          Secondary color
          <input
            type="color"
            value={secondary}
            onChange={(event) => setSecondary(event.target.value)}
          />
        </label>
        <label className="field">
          Border radius: {radius}px
          <input
            type="range"
            min={0}
            max={32}
            value={radius}
            onChange={(event) => setRadius(Number(event.target.value))}
          />
        </label>
      </div>
      <div
        style={{
          background: theme.colors.background.paper,
          color: theme.colors.text.primary,
          padding: 16,
          borderRadius: radius,
        }}
      >
        <h3>Theme preview</h3>
        <p>Shared Saplings typography and semantic colors.</p>
        <span
          style={{
            display: 'inline-block',
            background: primary,
            color: '#ffffff',
            padding: 10,
            borderRadius: radius,
          }}
        >
          Primary action
        </span>
        <span
          style={{
            display: 'inline-block',
            background: secondary,
            color: '#ffffff',
            padding: 10,
            borderRadius: radius,
          }}
        >
          Secondary action
        </span>
      </div>
      <p role="status">
        Primary text contrast: {contrast.ratio.toFixed(2)}:1 —{' '}
        {contrast.normalAA ? 'WCAG AA normal text passes' : 'WCAG AA normal text fails'}
      </p>
      <Button
        type="button"
        onClick={() =>
          download('saplings-branding.json', { mode, overrides, cssVariables: cssVariables(theme) })
        }
      >
        Export theme tokens
      </Button>
    </details>
  );
}
