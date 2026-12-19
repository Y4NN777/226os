import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { trades } from '../features/home/trades';
import { topicLabel, topicOf, TOPIC_SLUGS } from './tagOptions';

const MIGRATIONS = '../../db/migrations';

/** The subjects that every database has, as [slug, French label], read from the migrations. */
function storedSubjects(): string[][] {
  return readdirSync(MIGRATIONS)
    .filter((name) => name.endsWith('.sql'))
    .map((name) => readFileSync(`${MIGRATIONS}/${name}`, 'utf8'))
    .flatMap((sql) => [...sql.matchAll(/^INSERT INTO tags [^;]*;/gm)])
    .flatMap(([insert]) => [...insert.matchAll(/^ {2}\('([^']+)', '([^']+)'\)/gm)])
    .map(([, slug = '', label = '']) => [slug, label]);
}

describe('the vocabulary of the subjects', () => {
  it('is the same in the database and in the interface', () => {
    const known = TOPIC_SLUGS.map((slug) => [slug, topicLabel(slug, 'fr')]);
    expect(storedSubjects().sort()).toEqual(known.sort());
  });

  it('names a subject once', () => {
    for (const locale of ['fr', 'en'] as const) {
      const labels = TOPIC_SLUGS.map((slug) => topicLabel(slug, locale).toLowerCase());
      expect(labels.filter((label, i) => labels.indexOf(label) !== i)).toEqual([]);
    }
  });

  it('gives each field of work at least five subjects of its own', () => {
    for (const { id, tags } of trades) {
      expect(
        tags.filter((tag) => topicOf(tag) === undefined),
        id,
      ).toEqual([]);
      expect(
        tags.filter((tag) => !TOPIC_SLUGS.includes(tag)),
        id,
      ).toEqual([]);
      expect(new Set(tags).size, id).toBeGreaterThanOrEqual(5);
    }
  });
});
