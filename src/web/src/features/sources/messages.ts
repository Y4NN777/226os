// « Où s'informer » catalogue, merged by src/i18n/messages.ts. Keys start with 'sources.'.
// French typography rules are enforced by src/i18n/translate.test.ts. The sentences of the list are in sources.ts.
export const fr = {
  'sources.title': 'Où s’informer',
  'sources.lead': 'Des sites à lire, par métier. Chaque lien ouvre leur page d’accueil.',
  'sources.profession': 'Métier',
  'sources.profession.architecture': 'Architecture et pratiques',
  'sources.lang': 'Langue',
  'sources.all': 'Tous',
  'sources.lang.all': 'Toutes',
  'sources.share': 'Partager une lecture',
  'sources.share.from': 'Partager une lecture de {name}',
  'sources.empty': 'Aucun site dans cette langue pour ce métier',
  'sources.empty.body': 'Essayez l’autre langue, ou un autre métier.',
} as const;

/** English messages; the type forces the same keys as `fr`. */
export const en: Record<keyof typeof fr, string> = {
  'sources.title': 'Where to read',
  'sources.lead': 'Sites to read, by profession. Each link opens their home page.',
  'sources.profession': 'Profession',
  'sources.profession.architecture': 'Architecture and practice',
  'sources.lang': 'Language',
  'sources.all': 'All',
  'sources.lang.all': 'All',
  'sources.share': 'Share a reading',
  'sources.share.from': 'Share a reading from {name}',
  'sources.empty': 'No site in this language for this profession',
  'sources.empty.body': 'Try the other language, or another profession.',
};
