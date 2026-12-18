import { useMemo, useState, type ReactNode } from 'react';
import { createTheme, getSemanticColors, spacingPx } from '@saplings/uikit/core';
import { storyTheme } from '../../.storybook/story-theme.tsx';

export interface CatalogIcon {
  componentName: string;
  slug: string;
}

export function iconMetadata<T extends { displayName?: string }>(
  icons: Record<string, T>,
): CatalogIcon[] {
  return Object.entries(icons)
    .map(([componentName, icon]) => {
      const slug = /^SaplingsIcon\((.+)\)$/.exec(icon.displayName ?? '')?.[1];
      if (!slug) throw new Error(`Missing icon name for ${componentName}`);
      return { componentName, slug };
    })
    .sort((a, b) => a.slug.localeCompare(b.slug));
}

export function IconGallery({
  icons,
  renderIcon,
  packageName,
  globals,
}: {
  icons: CatalogIcon[];
  renderIcon: (name: string) => ReactNode;
  packageName: string;
  globals: Record<string, unknown>;
}) {
  const [query, setQuery] = useState('');
  const { mode, density } = storyTheme(globals);
  const theme = createTheme(mode, { density });
  const colors = getSemanticColors(theme);
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return icons.filter(
      ({ slug, componentName }) =>
        slug.includes(needle) || componentName.toLowerCase().includes(needle),
    );
  }, [icons, query]);
  const gap = spacingPx(2, density);
  return (
    <section
      aria-label="Icon catalog"
      style={{ color: colors.text, fontFamily: theme.typography.fontFamily }}
    >
      <p>Browse {icons.length} shared icons. Search by icon name or component name.</p>
      <label htmlFor="icon-search" style={{ display: 'block', fontWeight: 600 }}>
        Search icons
      </label>
      <input
        id="icon-search"
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Try search, arrow or home"
        style={{
          marginTop: gap,
          padding: gap,
          color: colors.text,
          background: colors.surface,
          border: `1px solid ${colors.border}`,
          borderRadius: theme.shape.borderRadius,
        }}
      />
      <p role="status">
        Showing {filtered.length} of {icons.length} icons
      </p>
      {filtered.length === 0 ? (
        <p>No icons match “{query}”.</p>
      ) : (
        <ul
          style={{
            listStyle: 'none',
            padding: 0,
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))',
            gap,
          }}
        >
          {filtered.map(({ componentName, slug }) => (
            <li
              key={slug}
              style={{
                minWidth: 0,
                padding: gap,
                background: colors.surface,
                border: `1px solid ${colors.border}`,
                borderRadius: theme.shape.borderRadius,
              }}
            >
              <div aria-hidden="true" style={{ marginBottom: gap }}>
                {renderIcon(componentName)}
              </div>
              <code style={{ display: 'block', overflowWrap: 'anywhere' }}>{componentName}</code>
              <small style={{ color: colors.textMuted, overflowWrap: 'anywhere' }}>
                {packageName}/icons/{slug}
              </small>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
