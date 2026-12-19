import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { Theme } from '@astryxdesign/core/theme';
import { codeColors, kindTones, theme226os, tokens } from './theme226os';

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (channels[0] ?? 0) + 0.7152 * (channels[1] ?? 0) + 0.0722 * (channels[2] ?? 0);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
}

function pair(token: string): [string, string] {
  const value = tokens[token];
  if (!Array.isArray(value)) throw new Error(`${token} must be a [light, dark] tuple`);
  return value;
}

describe('Graphite & Lime theme tokens', () => {
  it('is a defined Astryx theme named 226os', () => {
    expect(theme226os).toMatchObject({ name: '226os' });
  });

  it('maps the DESIGN.md palette onto Astryx slots for both modes', () => {
    expect(pair('--color-accent')).toEqual(['#4D721D', '#BDE874']);
    expect(pair('--color-background-body')).toEqual(['#F6F7F4', '#111710']);
    expect(pair('--color-background-surface')).toEqual(['#FFFFFF', '#1B241A']);
    expect(pair('--color-text-primary')).toEqual(['#1D2420', '#F4F7EF']);
  });

  it('keeps the focus ring distinct from the brand green', () => {
    expect(pair('--focus-outline-color')).toEqual(['#275DCA', '#9CC4FF']);
    expect(pair('--focus-outline-color')).not.toEqual(pair('--color-accent'));
  });

  it.each([
    ['--color-on-accent', '--color-accent', 4.5],
    ['--color-text-primary', '--color-background-body', 4.5],
    ['--color-text-primary', '--color-background-surface', 4.5],
    ['--color-text-secondary', '--color-background-surface', 4.5],
    ['--color-text-accent', '--color-background-surface', 4.5],
    ['--color-text-primary', '--color-neutral', 4.5],
    ['--color-text-secondary', '--color-neutral', 4.5],
    ['--color-text-error', '--color-background-surface', 4.5],
    ['--color-text-success', '--color-background-surface', 4.5],
    ['--color-text-warning', '--color-background-surface', 4.5],
    ['--focus-outline-color', '--color-background-surface', 3],
    ['--color-on-error', '--color-error', 4.5],
    ['--color-track', '--color-background-surface', 3],
    ['--color-track', '--color-background-popover', 3],
  ])('%s on %s meets WCAG contrast %s:1 in light and dark', (fg, bg, min) => {
    const [fgLight, fgDark] = pair(fg);
    const [bgLight, bgDark] = pair(bg);
    expect(contrast(fgLight, bgLight)).toBeGreaterThanOrEqual(min);
    expect(contrast(fgDark, bgDark)).toBeGreaterThanOrEqual(min);
  });

  it.each(kindTones)('writes the %s content pill at 4.5:1 or more in light and dark', (tone) => {
    const [fgLight, fgDark] = pair(`--color-kind-${tone}-text`);
    const [bgLight, bgDark] = pair(`--color-kind-${tone}`);
    expect(contrast(fgLight, bgLight)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(fgDark, bgDark)).toBeGreaterThanOrEqual(4.5);
  });

  it('emits the product tokens Astryx has no slot for, in both modes', () => {
    render(<Theme theme={theme226os}>content</Theme>);
    const css = [...document.querySelectorAll('style')].map((el) => el.textContent).join('\n');
    expect(css).toContain('--color-brand-middle: light-dark(#4D721D, #86B843)');
    expect(css).toContain('--color-kind-need: light-dark(#DCF2E2, #1B3A27)');
  });

  it('takes its round shapes from the approved mockup', () => {
    const css = readFileSync('src/styles/tokens.css', 'utf8');
    expect(css).toMatch(/--radius-card: 20px;/);
    expect(css).toMatch(/--radius-field: 13px;/);
    expect(css).toMatch(/--radius-media: 28px;/);
    expect(css).toMatch(/--radius-button: 9999px;/);
  });

  it('marks the current tab with a filled pill, never with an underline', () => {
    const css = readFileSync('src/styles/ui.css', 'utf8');
    expect(css).toMatch(/\.astryx-tab-indicator\s*\{\s*display: none;/);
    expect(css).toMatch(/\.astryx-tab\[aria-selected='true'\][^{]*\{\s*background:/);
  });

  it('sets the Astryx body size to 16px (core default is 14px)', () => {
    render(<Theme theme={theme226os}>content</Theme>);
    const css = [...document.querySelectorAll('style')].map((el) => el.textContent).join('\n');
    expect(css).toMatch(/--_scaled-font-size-base:\s*min\(calc\(1rem /);
  });

  it('takes control heights from the product tokens, finer with a mouse than with a finger', () => {
    expect(tokens['--size-element-sm']).toBe('var(--control-sm)');
    expect(tokens['--size-element-md']).toBe('var(--control-md)');
    expect(tokens['--size-element-lg']).toBe('var(--control-lg)');
    const css = readFileSync('src/styles/tokens.css', 'utf8');
    const [root = '', touch = ''] = css.split('@media (max-width: 1023px), (pointer: coarse)');
    expect(root).toMatch(/--control-sm: 34px;\s*--control-md: 40px;\s*--control-lg: 46px;/);
    expect(touch).toMatch(/--control-sm: 36px;\s*--control-md: 44px;\s*--control-lg: 52px;/);
  });

  it.each(['--color-background-body', '--color-background-surface'])(
    'keeps input outlines at 3:1 or more on %s',
    (surface) => {
      const [light, dark] = pair('--color-border-emphasized');
      const [surfaceLight, surfaceDark] = pair(surface);
      expect(contrast(light, surfaceLight)).toBeGreaterThanOrEqual(3);
      expect(contrast(dark, surfaceDark)).toBeGreaterThanOrEqual(3);
    },
  );

  it('reads code on the night surface at 4.5:1 or more, in both modes', () => {
    const { background, ...colors } = codeColors;
    expect(background).toBe('#0B0F0C');
    for (const [name, color] of Object.entries(colors)) {
      expect(contrast(color, background), name).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('uses the self-hosted product font for body and headings', () => {
    expect(tokens['--font-family-body']).toBe('var(--font-product)');
    expect(tokens['--font-family-heading']).toBe('var(--font-product)');
    expect(String(tokens['--font-family-code'])).not.toMatch(/url\(|https?:/);
  });

  it('maps the product shape tokens onto Astryx radius slots', () => {
    expect(tokens['--radius-container']).toBe('var(--radius-card)');
    expect(tokens['--radius-page']).toBe('var(--radius-media)');
    expect(tokens['--radius-full']).toBe('var(--radius-button)');
  });
});
