// « À suivre » catalogue, merged by src/i18n/messages.ts. Keys start with 'industry.'.
// French typography rules are enforced by src/i18n/translate.test.ts.
export const fr = {
  'industry.title': 'À suivre',
  'industry.lead': 'Ce que l’industrie publie. Chaque lien ouvre l’article chez son auteur.',
  'industry.themes': 'Thèmes',
  'industry.theme.all': 'Tout',
  'industry.theme.africa': 'Numérique en Afrique',
  'industry.theme.ai': 'IA',
  'industry.theme.data': 'Données',
  'industry.theme.web': 'Web',
  'industry.theme.mobile': 'Mobile',
  'industry.theme.embedded': 'Embarqué',
  'industry.theme.blockchain': 'Blockchain',
  'industry.theme.security': 'Sécurité',
  'industry.theme.infrastructure': 'Infrastructure',
  'industry.theme.open-source': 'Open source',
  'industry.theme.tools': 'Langages et outils',
  'industry.list': 'Liens récents',
  'industry.more': 'Afficher plus de liens',
  'industry.all': 'Tout le fil',
  'industry.empty': 'Rien à suivre pour l’instant',
  'industry.empty.body': 'Les prochains liens apparaîtront ici.',
  'industry.note':
    'Titres et liens repris de sources ouvertes, dans leur langue. Nous ne gardons pas ce que vous ouvrez.',
} as const;

/** English messages; the type forces the same keys as `fr`. */
export const en: Record<keyof typeof fr, string> = {
  'industry.title': 'To follow',
  'industry.lead': 'What the industry publishes. Each link opens the post on its author’s site.',
  'industry.themes': 'Themes',
  'industry.theme.all': 'All',
  'industry.theme.africa': 'Digital Africa',
  'industry.theme.ai': 'AI',
  'industry.theme.data': 'Data',
  'industry.theme.web': 'Web',
  'industry.theme.mobile': 'Mobile',
  'industry.theme.embedded': 'Embedded',
  'industry.theme.blockchain': 'Blockchain',
  'industry.theme.security': 'Security',
  'industry.theme.infrastructure': 'Infrastructure',
  'industry.theme.open-source': 'Open source',
  'industry.theme.tools': 'Languages and tools',
  'industry.list': 'Recent links',
  'industry.more': 'Show more links',
  'industry.all': 'See all',
  'industry.empty': 'Nothing to follow for now',
  'industry.empty.body': 'The next links will appear here.',
  'industry.note':
    'Titles and links from open sources, in their own language. We do not keep what you open.',
};
