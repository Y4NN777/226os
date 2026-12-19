import { describe, expect, it } from 'vitest';
import { suggestTags } from './SuggestedTags';

describe('suggestTags', () => {
  it('names the subjects of any profession found in the text', () => {
    expect(suggestTags('Mon ESP32 perd le réseau, je publie sur Kubernetes', [])).toEqual(
      expect.arrayContaining(['esp32', 'kubernetes']),
    );
    expect(suggestTags('Un pilote en langage C pour Arduino', [])).toEqual(['arduino', 'c']);
  });

  it('does not take everyday French for a one-letter language', () => {
    expect(suggestTags('C’est lent, et c est pire avec notre équipe en c’est-à-dire', [])).toEqual(
      [],
    );
  });
});
