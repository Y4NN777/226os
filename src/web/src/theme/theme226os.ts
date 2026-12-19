import { defineTheme } from '@astryxdesign/core/theme';
import { defineSyntaxTheme } from '@astryxdesign/core/theme/syntax';

type Token = string | [light: string, dark: string];

// Graphite & Lime (DESIGN.md section 2) mapped onto Astryx semantic token slots.
// Tuples are [light, dark]. Dark values are the proposed baseline (DES-04).
export const tokens: Record<string, Token> = {
  '--color-background-body': ['#F6F7F4', '#111710'],
  '--color-background-surface': ['#FFFFFF', '#1B241A'],
  '--color-background-popover': ['#FFFFFF', '#243021'],
  '--color-background-muted': ['#EDF2E7', '#2C3926'],
  '--color-text-primary': ['#1D2420', '#F4F7EF'],
  '--color-text-secondary': ['#576454', '#C1CCB9'],
  '--color-border': ['#DCE3D6', '#43503C'],
  // Input, select and textarea outlines: 3:1 or more on the body and card surfaces.
  '--color-border-emphasized': ['#828E7E', '#7E8E75'],
  // Secondary surfaces, hovers and the dialog scrim: the Astryx defaults are a blue grey.
  '--color-neutral': ['#E6ECDF', '#2C3926'],
  '--color-overlay': ['#0B0F0C80', '#0B0F0CB3'],
  '--color-overlay-hover': ['#2B440E0D', '#F4F7EF0F'],
  '--color-overlay-pressed': ['#2B440E1A', '#F4F7EF1F'],
  '--color-accent': ['#4D721D', '#BDE874'],
  '--color-on-accent': ['#FFFFFF', '#16220E'],
  '--color-text-accent': ['#4D721D', '#BDE874'],
  '--color-icon-accent': ['#4D721D', '#BDE874'],
  '--focus-outline-color': ['#275DCA', '#9CC4FF'],
  '--color-text-success': ['#28683F', '#8CDEA0'],
  '--color-text-warning': ['#8A540D', '#F3C46F'],
  '--color-text-error': ['#B42318', '#FFB0A8'],
  '--color-text-info': ['#1F4FA8', '#9CC4FF'],
  // Status fills and their text (DESIGN.md 2.1; pairs audited in prototypes/html tokens.css).
  '--color-success-muted': ['#E3F1E7', '#1B3324'],
  '--color-on-success-muted': ['#28683F', '#8CDEA0'],
  '--color-info-muted': ['#E4ECFA', '#1D2F4D'],
  '--color-on-info-muted': ['#1F4FA8', '#9CC4FF'],
  '--color-warning-muted': ['#FBEFD9', '#3A2D12'],
  '--color-on-warning-muted': ['#8A540D', '#F3C46F'],
  '--color-error-muted': ['#FCE8E5', '#3E1F1C'],
  '--color-on-error-muted': ['#B42318', '#FFB0A8'],
  '--color-icon-secondary': ['#576454', '#C1CCB9'],
  '--color-icon-success': ['#28683F', '#8CDEA0'],
  '--color-icon-info': ['#1F4FA8', '#9CC4FF'],
  '--color-icon-warning': ['#8A540D', '#F3C46F'],
  '--color-icon-error': ['#B42318', '#FFB0A8'],
  '--color-skeleton': ['#E3EADC', '#2C3926'],
  // The two green ribbons of the mark; the first one takes the text colour.
  '--color-brand-middle': ['#4D721D', '#86B843'],
  '--color-brand-base': ['#A9DC55', '#A9DC55'],
  // Control heights (tokens.css: finer with a mouse, 44px and up with a finger). Astryx reads
  // these for buttons, inputs, selectors and tabs, so one change sets every page.
  '--size-element-sm': 'var(--control-sm)',
  '--size-element-md': 'var(--control-md)',
  '--size-element-lg': 'var(--control-lg)',
  '--font-family-body': 'var(--font-product)',
  '--font-family-heading': 'var(--font-product)',
  '--font-family-code': 'ui-monospace, SFMono-Regular, Consolas, "Liberation Mono", monospace',
  // Product shape tokens map directly to the matching Astryx slots.
  '--radius-container': 'var(--radius-card)',
  '--radius-page': 'var(--radius-media)',
  '--radius-full': 'var(--radius-button)',
};

// Code keeps one dark surface in both modes (DESIGN.md 2.2), so a block reads the same everywhere.
export const codeColors = {
  keyword: '#BDE874',
  string: '#F3C46F',
  comment: '#9AA893',
  number: '#FFB0A8',
  function: '#9CC4FF',
  type: '#8CDEA0',
  variable: '#F4F7EF',
  operator: '#C1CCB9',
  constant: '#FFB0A8',
  tag: '#BDE874',
  attribute: '#9CC4FF',
  property: '#9CC4FF',
  punctuation: '#C1CCB9',
  background: '#0B0F0C',
} as const;

export const theme226os = defineTheme({
  name: '226os',
  syntax: defineSyntaxTheme({ name: '226os-code', tokens: codeColors }),
  // DESIGN.md: 16px body text (Astryx core default is 14px). ratio 1.2 is the documented default.
  typography: { scale: { base: 16, ratio: 1.2 } },
  tokens,
  components: {
    // Buttons and link-buttons share the landing's fully rounded silhouette.
    button: { base: { borderRadius: 'var(--radius-button)' } },
    // Astryx paints the bare track with the muted surface, so a bar at 0 % vanishes on a muted
    // card (the profile checklist). The border tone keeps the track visible on every surface.
    'progress-bar-track': { base: { backgroundColor: 'var(--color-border)' } },
  },
});
