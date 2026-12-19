// The help page, merged by src/i18n/messages.ts. Keys start with 'help.'.
/** French messages: the source catalogue, whose keys define `MessageKey`. */
export const fr = {
  'help.title': 'Aide',
  'help.direct': 'Accès directs',
  'help.password': 'Mot de passe oublié',
  'help.solution': 'Trouver une solution',
  'help.report': 'Signaler une erreur dans une fiche',
  'help.report.hint': 'Ouvrez la fiche dans Découvrir, puis «\u00A0Signaler une erreur\u00A0».',
  'help.content': 'Signaler un message ou une lecture partagée',
  'help.content.hint':
    'Connectez-vous, puis utilisez le drapeau à côté du contenu. La modération ne lit que ce qui est signalé, et personne ne saura que cela vient de vous.',
  'help.visibility': 'Choisir qui voit votre profil',
  'help.data': 'Télécharger vos données ou supprimer votre compte',
  'help.team': 'Joindre l’équipe',
  'help.team.text':
    'L’équipe répond sur la page publique du projet, sur GitHub. Il faut un compte GitHub, et tout le monde peut lire ce que vous écrivez.',
  'help.team.advice':
    'N’y écrivez rien de personnel\u00A0: ni adresse e-mail, ni mot de passe, ni clé, ni donnée d’une autre personne.',
  'help.team.link': 'Ouvrir un sujet sur GitHub',
} as const;

/** English messages; the type forces the same keys as `fr`. */
export const en: Record<keyof typeof fr, string> = {
  'help.title': 'Help',
  'help.direct': 'Direct links',
  'help.password': 'Forgotten password',
  'help.solution': 'Find a solution',
  'help.report': 'Report an error in a resource',
  'help.report.hint': 'Open the resource in Discover, then “Report an error”.',
  'help.content': 'Report a message or a shared reading',
  'help.content.hint':
    'Sign in, then use the flag next to it. Moderation only reads what is reported, and nobody will know it came from you.',
  'help.visibility': 'Choose who sees your profile',
  'help.data': 'Download your data or delete your account',
  'help.team': 'Reach the team',
  'help.team.text':
    'The team answers on the public page of the project, on GitHub. You need a GitHub account, and everyone can read it.',
  'help.team.advice':
    'Write nothing personal there: no email address, no password, no key, no data about someone else.',
  'help.team.link': 'Open an issue on GitHub',
};
