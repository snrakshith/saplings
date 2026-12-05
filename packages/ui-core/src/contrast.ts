/** WCAG relative luminance for opaque sRGB hex colors. */
export function relativeLuminance(color: string): number {
  if (!/^#[a-fA-F0-9]{6}$/.test(color)) throw Error('Expected #RRGGBB color');
  const channels = [1, 3, 5].map((offset) => {
    const value = Number.parseInt(color.slice(offset, offset + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

export function contrastRatio(foreground: string, background: string): number {
  const a = relativeLuminance(foreground);
  const b = relativeLuminance(background);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

export function textContrast(foreground: string, background: string) {
  const ratio = contrastRatio(foreground, background);
  return { ratio, normalAA: ratio >= 4.5, largeAA: ratio >= 3, normalAAA: ratio >= 7 };
}
