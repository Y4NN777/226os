import { expect, it } from 'vitest';
import { validateSetupSearch } from './routeSearch';

it('keeps the path of a file, an empty one for « none », and drops the rest', () => {
  expect(validateSetupSearch({ file: '.claude/agents/qa.md', x: 1 })).toEqual({
    file: '.claude/agents/qa.md',
  });
  expect(validateSetupSearch({ file: '' })).toEqual({ file: '' });
  for (const file of ['../x', '/x', 'a\nb', 'a'.repeat(241), 3, ['a'], null]) {
    expect(validateSetupSearch({ file })).toEqual({});
  }
});
