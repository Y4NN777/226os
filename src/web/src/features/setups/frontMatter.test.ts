import { describe, expect, it } from 'vitest';
import { readFrontMatter } from './frontMatter';

describe('the front matter of a skill or an agent', () => {
  it('gives the name, what it is for, the model and the tools, and takes them off the text', () => {
    expect(
      readFrontMatter(
        '---\nname: lead\ndescription: "Plans: then asks"\ntools: Read, Bash\nmodel: opus\neffort: high\n---\n\n# Lead\n',
      ),
    ).toEqual({
      name: 'lead',
      description: 'Plans: then asks',
      tools: 'Read, Bash',
      model: 'opus',
      others: ['effort'],
      body: '\n# Lead\n',
    });
  });

  it('reads folded and kept blocks, lists, and Windows line ends', () => {
    const read = readFrontMatter(
      [
        '---',
        'description: >-',
        '  Reviews the work,',
        '  then says what is missing.',
        'name: |',
        '  review',
        'allowed-tools:',
        '  - Read',
        '  - "Grep"',
        'hooks:',
        '  Stop:',
        '    - command: x',
        '---',
        'Body',
      ].join('\r\n'),
    );
    expect(read).toEqual({
      description: 'Reviews the work, then says what is missing.',
      name: 'review',
      tools: 'Read, Grep',
      others: ['hooks'],
      body: 'Body',
    });
    expect(readFrontMatter('---\ntools: [Read, "Grep"]\n---\n').tools).toBe('Read, Grep');
    expect(readFrontMatter('---\ndescription: one\n  two\n---\n').description).toBe('one two');
  });

  it('leaves a text alone when it has none, so that nothing is hidden', () => {
    for (const text of [
      '# Title\n---\na: b\n---\n',
      '---\nOrders written between two rules.\n---\nText',
      '---\nname: never closed\n',
      '',
    ]) {
      expect(readFrontMatter(text)).toEqual({ others: [], body: text });
    }
  });

  it('is not slowed by a long hostile text', () => {
    const start = performance.now();
    readFrontMatter(`---\n${'a:\n'.repeat(60_000)}`);
    readFrontMatter(`---\n${' '.repeat(200_000)}x`);
    expect(performance.now() - start).toBeLessThan(1000);
  });
});
