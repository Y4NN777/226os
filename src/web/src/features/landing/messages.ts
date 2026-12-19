// landing catalogue, merged by src/i18n/messages.ts. Keys start with 'landing.'.
// French typography rules are enforced by src/i18n/translate.test.ts.
/** French messages: the source catalogue, whose keys define `MessageKey`. */
export const fr = {
  'landing.title': 'Les projets avancent mieux à plusieurs',
  'landing.hero.a': 'Les projets avancent mieux',
  'landing.hero.em': 'à plusieurs',
  'landing.lede':
    'Votre projet open source mérite une équipe. IA, données, blockchain, mobile, embarqué\u00A0: montrez-le, trouvez du renfort et des gens de votre métier, dans votre pays et au-delà.',
  'landing.hero.projects': 'Voir les projets',
  'landing.hero.publish': 'Publier le mien',
  'landing.search.label': 'Rechercher sur Open Stack',
  'landing.search.placeholder': 'Un projet, une API, un problème',
  'landing.search.submit': 'Rechercher',

  'landing.projects.title': 'Projets à rejoindre',
  'landing.projects.all': 'Tous les projets',
  'landing.projects.needs.none': 'Aucune demande ouverte',
  'landing.projects.needs.one': '1 demande ouverte',
  'landing.projects.needs.many': '{n} demandes ouvertes',
  'landing.people.title': 'Qui construit ici',
  'landing.people.all': 'Toutes les personnes',
  'landing.articles.title': 'Développer à l’ère des agents',
  'landing.articles.all': 'Tous les articles',
  'landing.catalogue.title': 'Modèles, données et outils',
  'landing.catalogue.all': 'Tout le catalogue',
  'landing.catalogue.updated': 'Mis à jour le {date}',

  'landing.why.title': 'Des réponses qui tiennent la route',
  'landing.why.all': 'Toutes les questions',
  'landing.why.verified.title': 'Vérifiable',
  'landing.why.verified.text': 'Réponses acceptées, sources citées, dates de vérification.',
  'landing.why.local.title': 'Vos réalités',
  'landing.why.local.text':
    'Langues locales, données rares, connexions lentes\u00A0: des sujets centraux.',
  'landing.why.lang.title': 'Deux langues',
  'landing.why.lang.text': 'Publiez en français ou en anglais, tel quel.',
  'landing.why.profile.title': 'Travail visible',
  'landing.why.profile.text': 'Un profil qui montre ce que vous savez faire.',

  'landing.end.title': 'Montrez ce que vous construisez.',

  'landing.nav.label': 'Rubriques',
  'landing.nav.home': 'Open Stack, accueil',
  'landing.nav.projects': 'Projets',
  'landing.nav.solve': 'Résoudre',
  'landing.nav.discover': 'Découvrir',
  'landing.nav.learn': 'Apprendre',
  'landing.nav.connect': 'Connect',
  'landing.nav.themeLight': 'Thème clair',
  'landing.nav.themeDark': 'Thème sombre',
  'landing.nav.signin': 'Se connecter',
  'landing.nav.signup': 'Créer un compte',

  'landing.footer.source': 'Code source',
  'landing.footer.licence': 'Licence Apache 2.0',
  'landing.footer.language': 'Langue',
} as const;

/** English messages; the type forces the same keys as `fr`. */
export const en: Record<keyof typeof fr, string> = {
  'landing.title': 'Projects move faster together',
  'landing.hero.a': 'Projects move faster',
  'landing.hero.em': 'together',
  'landing.lede':
    'Your open source project deserves a team. AI, data, blockchain, mobile, embedded: show it, find help and people in your field, in your country and beyond.',
  'landing.hero.projects': 'See the projects',
  'landing.hero.publish': 'Publish mine',
  'landing.search.label': 'Search Open Stack',
  'landing.search.placeholder': 'A project, an API, a problem',
  'landing.search.submit': 'Search',

  'landing.projects.title': 'Projects to join',
  'landing.projects.all': 'All projects',
  'landing.projects.needs.none': 'No open request',
  'landing.projects.needs.one': '1 open request',
  'landing.projects.needs.many': '{n} open requests',
  'landing.people.title': 'Who builds here',
  'landing.people.all': 'Everyone',
  'landing.articles.title': 'Building in the age of agents',
  'landing.articles.all': 'All articles',
  'landing.catalogue.title': 'Models, data and tools',
  'landing.catalogue.all': 'The whole catalogue',
  'landing.catalogue.updated': 'Updated on {date}',

  'landing.why.title': 'Answers that hold up',
  'landing.why.all': 'All questions',
  'landing.why.verified.title': 'Verifiable',
  'landing.why.verified.text': 'Accepted answers, cited sources, check dates.',
  'landing.why.local.title': 'Your reality',
  'landing.why.local.text': 'Local languages, scarce data, slow connections: core topics.',
  'landing.why.lang.title': 'Two languages',
  'landing.why.lang.text': 'Post in French or English, kept as written.',
  'landing.why.profile.title': 'Visible work',
  'landing.why.profile.text': 'A profile that shows what you can do.',

  'landing.end.title': 'Show what you are building.',

  'landing.nav.label': 'Areas',
  'landing.nav.home': 'Open Stack, home',
  'landing.nav.projects': 'Projects',
  'landing.nav.solve': 'Solve',
  'landing.nav.discover': 'Discover',
  'landing.nav.learn': 'Learn',
  'landing.nav.connect': 'Connect',
  'landing.nav.themeLight': 'Light theme',
  'landing.nav.themeDark': 'Dark theme',
  'landing.nav.signin': 'Sign in',
  'landing.nav.signup': 'Create an account',

  'landing.footer.source': 'Source code',
  'landing.footer.licence': 'Apache 2.0 licence',
  'landing.footer.language': 'Language',
};
