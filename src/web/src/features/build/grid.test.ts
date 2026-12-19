import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync('src/features/build/build.css', 'utf8');
const shell = readFileSync('src/styles/shell.css', 'utf8');
const px = (text: string, pattern: RegExp) => Number(pattern.exec(text)?.[1]);
const columnsFrom = (count: number) =>
  px(
    css,
    new RegExp(
      `@container \\(min-width: (\\d+)px\\) \\{\\s*\\.build-grid \\{\\s*grid-template-columns: repeat\\(${String(count)}`,
    ),
  );

// jsdom has no layout: the widths are computed from the rules.
describe('the grid of projects', () => {
  it.each([
    [1280, 2],
    [1440, 4],
  ])('holds, in a window of %i px beside the menu, %i cards a row', (window, columns) => {
    const menu = px(shell, /--shell-sidebar-width: (\d+)px/);
    const gutter = px(shell, /min-width: 1280px\)[^}]*--shell-gutter: (\d+)px/);
    const content = window - menu - gutter * 2;
    expect(content >= columnsFrom(4) ? 4 : content >= columnsFrom(2) ? 2 : 1).toBe(columns);
  });

  it('keeps one card a row on a 360 px phone', () => {
    expect(css).toMatch(/\.build-grid \{[^}]*grid-template-columns: minmax\(0, 1fr\);/);
    expect(columnsFrom(2)).toBeGreaterThan(360);
  });
});
