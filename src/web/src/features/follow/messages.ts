// Following a project or a person, merged by src/i18n/messages.ts. Keys start with 'follow.'.
// French typography rules are enforced by src/i18n/translate.test.ts.
export const fr = {
  'follow.start': 'Suivre',
  'follow.stop': 'Ne plus suivre',
  'follow.stop.one': 'Ne plus suivre {name}',
  'follow.count.one': 'Suivi par 1 membre',
  'follow.count.many': 'Suivi par {count} membres',
  'follow.title': 'Suivis',
  'follow.lead': 'Personne d’autre que vous ne voit cette liste.',
  'follow.projects': 'Projets',
  'follow.people': 'Personnes',
  'follow.more': 'Voir plus',
  'follow.empty': 'Vous ne suivez rien pour l’instant',
  'follow.empty.body':
    'Le bouton «\u00A0Suivre\u00A0» est sur la page d’un projet et sur un profil.',
  'follow.empty.projects': 'Voir les projets',
  'follow.signIn': 'Se connecter pour voir vos suivis',
};

export const en: Record<keyof typeof fr, string> = {
  'follow.start': 'Follow',
  'follow.stop': 'Unfollow',
  'follow.stop.one': 'Unfollow {name}',
  'follow.count.one': 'Followed by 1 member',
  'follow.count.many': 'Followed by {count} members',
  'follow.title': 'Following',
  'follow.lead': 'Nobody but you sees this list.',
  'follow.projects': 'Projects',
  'follow.people': 'People',
  'follow.more': 'Show more',
  'follow.empty': 'You are not following anything yet',
  'follow.empty.body': 'The “Follow” button is on the page of a project and on a profile.',
  'follow.empty.projects': 'Browse projects',
  'follow.signIn': 'Sign in to see what you follow',
};
