import { createElement, useState } from 'react';
import registry from 'virtual:saplings-console-icons';
import { Alert, Button, Checkbox, Input, MurphiThemeProvider, Switch } from '@saplings/murphi-ui';
import { createTheme, themeTokenSnapshot, textContrast } from '@saplings/uikit/core';
import type { ColorMode, Density } from '@saplings/types/ui';
import { download } from '../../api.js';

export function BrandingStudio() {
  const [mode, setMode] = useState<ColorMode>('light');
  const [primary, setPrimary] = useState('#166534');
  const [secondary, setSecondary] = useState('#4338ca');
  const [radius, setRadius] = useState(8);
  const [fontScale, setFontScale] = useState(1);
  const [density, setDensity] = useState<Density>('comfortable');
  const [direction, setDirection] = useState<'ltr' | 'rtl'>('ltr');
  const [sample, setSample] = useState('');
  const [icon, setIcon] = useState<keyof typeof registry.icons>('check');
  const [iconSize, setIconSize] = useState(24);
  const [checked, setChecked] = useState(false);
  const [enabled, setEnabled] = useState(true);
  const overrides = { primary, secondary, radius, fontScale, density, direction };
  const [versions, setVersions] = useState<
    {
      revision: number;
      mode: ColorMode;
      overrides: typeof overrides;
      icon: keyof typeof registry.icons;
      iconSize: number;
    }[]
  >([]);
  const [sequence, setSequence] = useState(0);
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
        <label className="field">
          Typography scale: {fontScale.toFixed(2)}
          <input
            type="range"
            min={0.8}
            max={1.5}
            step={0.05}
            value={fontScale}
            onChange={(event) => setFontScale(Number(event.target.value))}
          />
        </label>
        <label className="field">
          Density
          <select
            aria-label="Density"
            value={density}
            onChange={(event) =>
              setDensity(event.target.value === 'compact' ? 'compact' : 'comfortable')
            }
          >
            <option value="comfortable">Comfortable</option>
            <option value="compact">Compact</option>
          </select>
        </label>
        <label className="field">
          Reading direction
          <select
            value={direction}
            onChange={(event) => setDirection(event.target.value === 'rtl' ? 'rtl' : 'ltr')}
          >
            <option value="ltr">Left to right</option>
            <option value="rtl">Right to left</option>
          </select>
        </label>
      </div>
      <div
        dir={direction}
        style={{
          background: theme.colors.background.paper,
          color: theme.colors.text.primary,
          padding: 16,
          borderRadius: radius,
        }}
      >
        <h3>Theme preview</h3>
        <p style={{ fontSize: theme.typography.body1.fontSize }}>
          Shared Saplings typography and semantic colors.
        </p>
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
      <section>
        <h3>Shared typography preview</h3>
        {(['h1', 'h2', 'h3', 'body1', 'body2', 'caption'] as const).map((key) => (
          <p
            key={key}
            style={{
              fontFamily: theme.typography.fontFamily,
              fontSize: theme.typography[key].fontSize,
              fontWeight: theme.typography[key].fontWeight,
              lineHeight: theme.typography[key].lineHeight,
            }}
          >
            {key}: Saplings design tokens
          </p>
        ))}
      </section>
      <section>
        <h3>Local theme revisions</h3>
        <p>Keep up to 10 drafts in this workspace session. Nothing is published.</p>
        <Button
          type="button"
          onClick={() => {
            setSequence(sequence + 1);
            setVersions((previous) =>
              [...previous, { revision: sequence + 1, mode, overrides, icon, iconSize }].slice(-10),
            );
          }}
        >
          Capture revision
        </Button>
        {versions.map((v) => (
          <div key={v.revision}>
            <span>
              Revision {v.revision} · {v.mode}
            </span>
            <Button
              type="button"
              onClick={() => {
                setMode(v.mode);
                setPrimary(v.overrides.primary);
                setSecondary(v.overrides.secondary);
                setRadius(v.overrides.radius);
                setFontScale(v.overrides.fontScale);
                setDensity(v.overrides.density);
                setDirection(v.overrides.direction);
                setIcon(v.icon);
                setIconSize(v.iconSize);
              }}
            >
              Restore draft
            </Button>
            <Button
              type="button"
              onClick={() =>
                download('saplings-theme-r' + v.revision + '.json', {
                  revision: v.revision,
                  mode: v.mode,
                  overrides: v.overrides,
                  icons: { catalogVersion: registry.version, name: v.icon, size: v.iconSize },
                  ...themeTokenSnapshot(createTheme(v.mode, v.overrides)),
                })
              }
            >
              Export revision
            </Button>
          </div>
        ))}
      </section>
      <MurphiThemeProvider key={mode} defaultMode={mode} overrides={overrides}>
        <div dir={direction} style={{ background: theme.colors.background.paper, padding: 16 }}>
          <h3>Interactive component states</h3>
          <Input
            label="Preview input"
            value={sample}
            onChange={(event) => setSample(event.target.value)}
            error={sample.length > 12 ? 'Maximum 12 characters' : undefined}
            helperText="Type a sample value"
          />
          <Checkbox
            label="Preview checkbox"
            checked={checked}
            onChange={(event) => setChecked(event.target.checked)}
          />
          <Switch
            label="Preview switch"
            checked={enabled}
            onChange={(event) => setEnabled(event.target.checked)}
          />
          <Button type="button" disabled={!enabled}>
            Preview action
          </Button>
          <Alert severity={checked ? 'success' : 'info'}>
            {checked ? 'Selected' : 'Not selected'}
          </Alert>
        </div>
      </MurphiThemeProvider>
      <label className="field">
        Semantic icon preview
        <select value={icon} onChange={(event) => setIcon(event.target.value as typeof icon)}>
          <option value="check">Success</option>
          <option value="info">Information</option>
          <option value="triangle-exclamation-point">Warning</option>
          {(['activity', 'alarm-clock', 'settings', 'shield', 'search'] as const).map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        Icon size
        <input
          type="range"
          min={16}
          max={48}
          value={iconSize}
          onChange={(event) => setIconSize(Number(event.target.value))}
        />
      </label>
      <svg
        role="img"
        aria-label={icon}
        width={iconSize}
        height={iconSize}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {registry.icons[icon].map(([tag, attrs], index) =>
          createElement(tag, { ...attrs, key: index }),
        )}
      </svg>
      <Button
        type="button"
        onClick={() => {
          setIcon('check');
          setIconSize(24);
        }}
      >
        Reset icon preview
      </Button>
      <p>
        Token schema: saplings-theme-v1. Shared icon catalog {registry.version}; web SVG preview,
        native rendering is separate.
      </p>
      <p>Secondary text contrast: {textContrast('#ffffff', secondary).ratio.toFixed(2)}:1</p>
      <p role="status">
        Primary text contrast: {contrast.ratio.toFixed(2)}:1 —{' '}
        {contrast.normalAA ? 'WCAG AA normal text passes' : 'WCAG AA normal text fails'}
      </p>
      <Button
        type="button"
        onClick={() =>
          download('saplings-branding.json', {
            mode,
            overrides,
            ...themeTokenSnapshot(theme),
            icon: { catalogVersion: registry.version, name: icon, size: iconSize },
          })
        }
      >
        Export theme tokens
      </Button>
    </details>
  );
}
