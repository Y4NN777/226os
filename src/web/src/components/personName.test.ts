import { describe, expect, it } from 'vitest';
import { personName } from './personName';

describe('personName', () => {
  it('gives the chosen name, then the username', () => {
    expect(personName({ display_name: 'Awa Traoré', username: 'awa' })).toEqual({
      name: 'Awa Traoré',
      handle: '@awa',
    });
  });

  it.each(['awa_dev', 'Awa_Dev', ' awa_dev ', '@awa_dev', ''])(
    'never says a pseudonym twice (« %s »)',
    (display_name) => {
      const person = personName({ display_name, username: 'awa_dev' });
      expect(person.handle).toBeNull();
      expect(person.name.toLowerCase()).toContain('awa_dev');
    },
  );
});
