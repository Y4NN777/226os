import { describe, expect, it } from 'vitest';
import { locales, type Locale } from './messages';

/*
 * The words the site does not use: it publishes articles, not teaching programmes. An article is « Comprendre »,
 * « Mettre en œuvre » or « Expérimenter »; a series is articles to follow in order, made of steps; the action is
 * « Trouver une solution ». « en cours » and "of course" say something else and stay allowed.
 */
const banned: Record<Locale, readonly RegExp[]> = {
  fr: [
    word('tutoriels?'),
    word('formations?'),
    word('leçons?'),
    word('ateliers?'),
    /(?<!\p{L})(?<!en |au )cours(?!\p{L})/iu,
    word('au programme'),
    word('poser une question'),
    word('coll(?:er|ez) (?:du|votre) code'),
    word('salons?'),
    /226/,
  ],
  en: [
    word('tutorials?'),
    word('trainings?'),
    word('lessons?'),
    word('workshops?'),
    /(?<!\p{L})(?<!of )courses?(?!\p{L})/iu,
    word('curricul(?:um|a)'),
    word('ask a question'),
    word('paste (?:your |some )?code'),
    word('salons?'),
    /226/,
  ],
};

/** `\b` takes an accented letter for a word end: « déformation » would match « formation ». */
function word(pattern: string): RegExp {
  return new RegExp(`(?<!\\p{L})(?:${pattern})(?!\\p{L})`, 'iu');
}

/**
 * Messages of other features, waiting for the change of their own page. Each line goes away with that
 * change. Never add one for a new text.
 */
const waiting: readonly string[] = [
  'feed.type.tutorial',
  'identity.welcome.learn.text',
  'discover.related.series',
  'project.kind.series',
  'legal.privacy.keep.progress',
];

type Catalogue = Record<Locale, Record<string, string>>;
const files = import.meta.glob<Catalogue>(['../features/*/messages.ts', './messages.ts'], {
  eager: true,
});

/** Every message of a language: the catalogue files one by one, so that one left out of the merge is read too. */
function messagesOf(locale: Locale): [string, string][] {
  return Object.values(files).flatMap((file) =>
    // The site file exports the merged `catalogs`; a feature file exports `fr` and `en`.
    Object.entries('catalogs' in file ? (file.catalogs as Catalogue)[locale] : file[locale]),
  );
}

const isBanned = (locale: Locale, text: string) =>
  banned[locale].some((pattern) => pattern.test(text.replaceAll('\u00A0', ' ')));

describe('the words a person reads', () => {
  it('reads every catalogue of the site', () => {
    expect(Object.keys(files).length).toBeGreaterThan(15);
    for (const locale of locales) expect(messagesOf(locale).length).toBeGreaterThan(500);
  });

  it.each(locales)('uses no banned word in %s', (locale) => {
    const found = messagesOf(locale).filter(
      ([key, text]) => !waiting.includes(key) && isBanned(locale, text),
    );
    expect(Object.fromEntries(found)).toEqual({});
  });

  it('tells a banned word from one that only looks like it', () => {
    for (const text of ['Suivre une formation', 'Les leçons', 'Un cours de Go', 'Au programme'])
      expect(isBanned('fr', text), text).toBe(true);
    for (const text of ['Une information', 'Envoi en cours', 'Au cours du projet', 'Le recours'])
      expect(isBanned('fr', text), text).toBe(false);
    expect(isBanned('en', 'A short course')).toBe(true);
    expect(isBanned('en', 'Of course, a source')).toBe(false);
  });
});
