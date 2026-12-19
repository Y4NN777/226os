// « Vos données » of the settings, merged by src/i18n/messages.ts. Keys start with 'data.'.
/** French messages: the source catalogue, whose keys define `MessageKey`. */
export const fr = {
  'settings.nav': 'Sections des paramètres',
  'settings.section.account': 'Compte',
  'settings.section.profile': 'Profil public',
  'settings.section.privacy': 'Confidentialité',
  'settings.section.appearance': 'Apparence',
  'settings.section.data': 'Données',
  'settings.row.edit': 'Modifier',
  'settings.row.named': '{action}\u00A0: {label}',
  'settings.row.add': 'Ajouter',
  'settings.onDevice': 'Sur cet appareil uniquement',
  'settings.account.email': 'Adresse e-mail',
  'settings.account.email.yes': 'Confirmée',
  'settings.account.email.no': 'À confirmer',
  'settings.account.password': 'Mot de passe',
  'settings.account.password.hint': 'Un code par e-mail, puis tous vos appareils sont déconnectés',
  'settings.account.profile': 'Profil public',
  'settings.account.profile.hint': 'Présentation, pays, langues, compétences, liens',
  'settings.profile.signIn': 'Connectez-vous pour compléter votre profil',
  'data.delete.hint': '14 jours pour changer d’avis',
  'data.delete.open': 'Supprimer',
  'data.signIn': 'Connectez-vous pour télécharger vos données ou supprimer votre compte',
  'data.export.title': 'Vos données',
  'data.export.text':
    'Un fichier JSON avec votre compte, votre profil et ce que vous avez écrit. Il ne nomme personne d’autre.',
  'data.export.action': 'Télécharger',
  'data.export.done': 'Fichier enregistré sur votre appareil.',
  'data.export.partial':
    'Ce fichier n’est pas complet\u00A0: il s’arrête aux 10\u00A0000 premiers éléments.',
  'data.export.limit': 'Trois téléchargements par heure. Réessayez plus tard.',
  'data.delete.title': 'Supprimer le compte',
  'data.delete.now':
    'Tout de suite\u00A0: vos sessions se ferment partout, et votre nom et votre profil disparaissent du site.',
  'data.delete.delay':
    'Pendant 14 jours\u00A0: vous pouvez changer d’avis en vous connectant. Ensuite, votre adresse e-mail, votre profil, vos brouillons et vos candidatures sont effacés pour de bon.',
  'data.delete.stays':
    'Ce qui reste\u00A0: vos questions, réponses, articles et messages publiés, signés «\u00A0Membre supprimé\u00A0».',
  'data.delete.projects':
    'Un projet public auquel d’autres ont participé reste, avec l’adresse de son dépôt, qui contient souvent votre pseudo GitHub. Passez-le d’abord en privé si cela compte pour vous.',
  'data.delete.backups': 'Nos sauvegardes gardent une copie jusqu’à leur expiration.',
  'data.delete.password.hint': 'Votre mot de passe confirme que c’est bien vous.',
  'data.delete.password.wrong': 'Mot de passe incorrect.',
  'data.delete.action': 'Supprimer mon compte',
  'data.delete.done': 'Votre compte sera effacé le {date}',
  'data.delete.done.text':
    'Il n’est déjà plus visible. Pour le garder, connectez-vous avant cette date.',
  'data.delete.off': 'La suppression n’est pas encore ouverte',
  'data.delete.off.text': 'Rien n’a été supprimé.',
  'data.team': 'Comment joindre l’équipe',
} as const;

/** English messages; the type forces the same keys as `fr`. */
export const en: Record<keyof typeof fr, string> = {
  'settings.nav': 'Settings sections',
  'settings.section.account': 'Account',
  'settings.section.profile': 'Public profile',
  'settings.section.privacy': 'Privacy',
  'settings.section.appearance': 'Appearance',
  'settings.section.data': 'Data',
  'settings.row.edit': 'Change',
  'settings.row.named': '{action}: {label}',
  'settings.row.add': 'Add',
  'settings.onDevice': 'This device only',
  'settings.account.email': 'Email address',
  'settings.account.email.yes': 'Confirmed',
  'settings.account.email.no': 'To confirm',
  'settings.account.password': 'Password',
  'settings.account.password.hint': 'A code by email, then all your devices are signed out',
  'settings.account.profile': 'Public profile',
  'settings.account.profile.hint': 'Introduction, country, languages, skills, links',
  'settings.profile.signIn': 'Sign in to fill in your profile',
  'data.delete.hint': '14 days to change your mind',
  'data.delete.open': 'Delete',
  'data.signIn': 'Sign in to download your data or delete your account',
  'data.export.title': 'Your data',
  'data.export.text':
    'A JSON file with your account, your profile and what you wrote. It names nobody else.',
  'data.export.action': 'Download',
  'data.export.done': 'File saved on your device.',
  'data.export.partial': 'This file is not complete: it stops at the first 10,000 items.',
  'data.export.limit': 'Three downloads an hour. Try again later.',
  'data.delete.title': 'Delete the account',
  'data.delete.now':
    'At once: you are signed out everywhere, and your name and profile leave the site.',
  'data.delete.delay':
    'For 14 days: you can change your mind by signing in. After that, your email address, profile, drafts and applications are erased for good.',
  'data.delete.stays':
    'What stays: the questions, answers, articles and messages you published, signed “Deleted member”.',
  'data.delete.projects':
    'A public project others took part in stays, with the address of its repository, which often holds your GitHub username. Make it private first if that matters to you.',
  'data.delete.backups': 'Our backups keep a copy until they expire.',
  'data.delete.password.hint': 'Your password confirms that it is you.',
  'data.delete.password.wrong': 'Wrong password.',
  'data.delete.action': 'Delete my account',
  'data.delete.done': 'Your account will be erased on {date}',
  'data.delete.done.text': 'It is already hidden. To keep it, sign in before that date.',
  'data.delete.off': 'Deletion is not open yet',
  'data.delete.off.text': 'Nothing was deleted.',
  'data.team': 'How to reach the team',
};
