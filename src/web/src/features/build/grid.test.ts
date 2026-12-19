import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync('src/features/build/build.css', 'utf8');
const shell = readFileSync('src/styles/shell.css', 'utf8');
const px = (text: string, pattern: RegExp) => Number(pattern.exec(text)?.[1]);

// jsdom has no layout: the widths are computed from the rules. The captures check the result.
describe('the grid of projects', () => {
  it('holds four cards a row in the content of a 1280 px window, beside the menu', () => {
    const menu = px(shell, /--shell-sidebar-width: (\d+)px/);
    const gutter = px(shell, /min-width: 1280px\)[^}]*--shell-gutter: (\d+)px/);
    const four = px(
      css,
      /@container \(min-width: (\d+)px\) \{\s*\.build-grid \{\s*grid-template-columns: repeat\(4/,
    );
    expect(1280 - menu - gutter * 2).toBeGreaterThanOrEqual(four);
  });

  it('keeps one card a row on a 360 px phone', () => {
    expect(css).toMatch(/\.build-grid \{[^}]*grid-template-columns: minmax\(0, 1fr\);/);
    const two = px(
      css,
      /@container \(min-width: (\d+)px\) \{\s*\.build-grid \{\s*grid-template-columns: repeat\(2/,
    );
    expect(two).toBeGreaterThan(360);
  });
});
