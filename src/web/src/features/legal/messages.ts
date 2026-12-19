export const fr = {
  'legal.privacy.title': 'Confidentialité',
  'legal.terms.title': 'Conditions',
  'legal.cookies.title': 'Cookies',
} as const;

/** English messages; the type forces the same keys as `fr`. */
export const en: Record<keyof typeof fr, string> = {
  'legal.privacy.title': 'Privacy',
  'legal.terms.title': 'Terms',
  'legal.cookies.title': 'Cookies',
};
