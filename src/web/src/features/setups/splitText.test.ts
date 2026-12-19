import { describe, expect, it } from 'vitest';
import { splitLines, splitMarkdown } from './splitText';

describe('a long Markdown text', () => {
  it('stays whole when it is short', () => {
    expect(splitMarkdown('# A\n\n# B', 100)).toEqual(['# A\n\n# B']);
  });

  it('is cut where a block starts, loses nothing, and never inside a block of code', () => {
    const code = '```sh\n# not a title\n\n# neither\n```\n';
    const text = `# A\n\n${'word '.repeat(10)}\n\n${code}\n# B\n\n${'word '.repeat(10)}\n\n# C\n`;
    const parts = splitMarkdown(text, 20);
    expect(parts.join('\n')).toBe(text);
    expect(parts.map((part) => part.split('\n')[0])).toEqual(['# A', '```sh', '# B', '# C']);
    expect(parts[1]).toContain(code);
  });

  it('is cut between paragraphs and items when it has no title, never inside an item or a table', () => {
    const long = 'first '.repeat(10);
    const text = `${long}\n\n  more\n\n| a |\n|---|\n| b |\n\nthen\n\n- ${long}\n  - inside\n- last`;
    expect(splitMarkdown(text, 10)).toEqual([
      `${long}\n\n  more\n\n| a |\n|---|\n| b |\n`,
      `then\n\n- ${long}\n  - inside`,
      '- last',
    ]);
  });

  it('gives each part the addresses of the links, except those shown in a block of code', () => {
    const text = `# A [x][y]\n\n${'word '.repeat(10)}\n\n# B\n\n~~~\n[no]: https://no.test\n~~~\n\n[y]: https://y.test`;
    const parts = splitMarkdown(text, 20);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts[0]).toContain('[y]: https://y.test');
    expect(parts[0]).not.toContain('no.test');
  });

  it('keeps everything after a block of code that is never closed', () => {
    const text = `${'a '.repeat(40)}\n\`\`\`\n# x\n\n# y`;
    expect(splitMarkdown(text, 10)).toEqual([text]);
  });
});

it('cuts a plain text by lines and loses nothing', () => {
  const text = Array.from({ length: 1001 }, (_, i) => `line ${String(i)}`).join('\n');
  const parts = splitLines(text, 400);
  expect(parts).toHaveLength(3);
  expect(parts.join('')).toBe(text);
});
