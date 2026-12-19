import { describe, expect, it } from 'vitest';
import { languageOptions, tagOptions } from './tagOptions';
import { toSlug } from './TagField';

describe('tagOptions', () => {
  it('suggests only tags the API accepts, each once', () => {
    const values = tagOptions.map((option) => option.value);
    expect(new Set(values).size).toBe(values.length);
    for (const value of values) expect(toSlug(value)).toBe(value);
  });
});

describe('languageOptions', () => {
  it('names each language in the interface language, with a code the API accepts', () => {
    expect(languageOptions('fr')).toContainEqual({ value: 'mos', label: 'Mooré' });
    expect(languageOptions('en')).toContainEqual({ value: 'fr', label: 'French' });
    for (const { value } of languageOptions('fr')) expect(value).toMatch(/^[a-z]{2,3}$/);
  });

  it('keeps a stored code it does not know', () => {
    expect(languageOptions('fr', ['kr', 'fr'])).toContainEqual({ value: 'kr', label: 'kr' });
    expect(languageOptions('fr', ['fr']).filter((option) => option.value === 'fr')).toHaveLength(1);
  });
});
