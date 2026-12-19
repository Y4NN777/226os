import { describe, expect, it } from 'vitest';
import { highlightParts } from './highlight';

const matches = (text: string, query: string) =>
  highlightParts(text, query)
    .filter((part) => part.isMatch)
    .map((part) => part.text);

describe('highlightParts', () => {
  it('marks the words that start with a word of the query, whatever the case and accents', () => {
    expect(matches('Sécurité des Webhooks', 'webhook securite')).toEqual(['Sécurité', 'Webhooks']);
  });

  it('does not mark the middle of a word, nor for a single letter', () => {
    expect(matches('Comprendre un webhook', 'hook a')).toEqual([]);
  });

  it('gives the text back unchanged, symbols and markup included', () => {
    const text = 'Un <b>webhook</b>, « deux fois » ?';
    expect(
      highlightParts(text, 'webhook')
        .map((part) => part.text)
        .join(''),
    ).toBe(text);
  });
});
