import { describe, expect, it } from 'vitest';
import { guessLanguage, isInsideFence, looksLikeCode } from './codeGuess';

describe('looksLikeCode', () => {
  it.each([
    ['TypeScript', 'const a = 1;\napp.use(express.json());'],
    ['Python', 'def main():\n    return 1'],
    ['a Python traceback', 'Traceback (most recent call last):\n  File "a.py", line 1'],
    ['Go', 'func main() {\n\tx := 1\n}'],
    ['a stack trace', 'TypeError: x is undefined\n    at run (a.js:1:2)'],
    ['JSON', '{\n  "id": "evt_1"\n}'],
  ])('accepts %s', (_name, text) => {
    expect(looksLikeCode(text)).toBe(true);
  });

  it.each([
    ['one line', 'const a = 1;'],
    ['prose', 'Bonjour,\nje reçois deux fois le même événement.\nMerci.'],
    ['a list', '- lire le corps\n- vérifier la signature'],
    ['prose that names code', 'J’utilise import et const.\nPuis rien ne marche ;\nune idée ?'],
    ['Markdown that already has a fence', 'Voici :\n```ts\nconst a = 1;\n```'],
  ])('leaves %s alone', (_name, text) => {
    expect(looksLikeCode(text)).toBe(false);
  });
});

describe('guessLanguage', () => {
  it.each([
    ['def main():\n    return 1', 'python'],
    ['func main() {\n\tx := 1\n}', 'go'],
    ["const a = require('a');\na();", 'typescript'],
    ['SELECT id\nFROM users;', 'sql'],
    ['{\n  "id": 1\n}', 'json'],
    ['curl -X POST \\\n  https://example.org', 'bash'],
    ['?\n?', ''],
  ])('%j is %s', (code, language) => {
    expect(guessLanguage(code)).toBe(language);
  });
});

describe('isInsideFence', () => {
  it('counts the fences before the caret', () => {
    const text = 'a\n```ts\nb\n```\nc';
    expect(isInsideFence(text, 1)).toBe(false);
    expect(isInsideFence(text, 9)).toBe(true);
    expect(isInsideFence(text, text.length)).toBe(false);
  });
});
