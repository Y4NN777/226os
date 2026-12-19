import type { Locale } from '../i18n/messages';
import type { TagOption } from './TagField';

/**
 * Suggestions only: the API has no tag list, and any other well-formed tag is accepted. Spelling
 * follows the tags already used by the demo data, so one subject keeps one tag.
 */
const COMMON_TAGS = [
  'agents',
  'android',
  'api',
  'auth',
  'bash',
  'cartographie',
  'ci-cd',
  'cors',
  'css',
  'django',
  'docker',
  'documentation',
  'fastapi',
  'flutter',
  'geodonnees',
  'git',
  'go',
  'hmac',
  'html',
  'java',
  'javascript',
  'kotlin',
  'kubernetes',
  'laravel',
  'linux',
  'llm',
  'mcp',
  'mobile-money',
  'node.js',
  'open-source',
  'paiements',
  'php',
  'postgresql',
  'python',
  'react',
  'rust',
  'securite',
  'sms',
  'sql',
  'tests',
  'typescript',
  'ussd',
  'webhooks',
] as const;

/** `COMMON_TAGS` as options for `TagField`; the label is the slug itself. */
export const tagOptions: readonly TagOption[] = COMMON_TAGS.map((tag) => ({
  value: tag,
  label: tag,
}));

/** Languages spoken across the continent, by ISO 639 code (browsers do not name all of them). */
const LANGUAGES: readonly (readonly [code: string, fr: string, en: string])[] = [
  ['aa', 'Afar', 'Afar'],
  ['af', 'Afrikaans', 'Afrikaans'],
  ['am', 'Amharique', 'Amharic'],
  ['ar', 'Arabe', 'Arabic'],
  ['bm', 'Bambara', 'Bambara'],
  ['dyu', 'Dioula', 'Dioula'],
  ['ee', 'Éwé', 'Ewe'],
  ['en', 'Anglais', 'English'],
  ['es', 'Espagnol', 'Spanish'],
  ['ff', 'Peul (fulfuldé)', 'Fula (Fulfulde)'],
  ['fon', 'Fon', 'Fon'],
  ['fr', 'Français', 'French'],
  ['ha', 'Haoussa', 'Hausa'],
  ['ig', 'Igbo', 'Igbo'],
  ['kg', 'Kikongo', 'Kongo'],
  ['ln', 'Lingala', 'Lingala'],
  ['mg', 'Malgache', 'Malagasy'],
  ['mos', 'Mooré', 'Mossi (Mooré)'],
  ['om', 'Oromo', 'Oromo'],
  ['pt', 'Portugais', 'Portuguese'],
  ['rn', 'Kirundi', 'Kirundi'],
  ['rw', 'Kinyarwanda', 'Kinyarwanda'],
  ['sn', 'Shona', 'Shona'],
  ['so', 'Somali', 'Somali'],
  ['st', 'Sotho', 'Sotho'],
  ['sw', 'Swahili', 'Swahili'],
  ['ti', 'Tigrigna', 'Tigrinya'],
  ['tn', 'Tswana', 'Tswana'],
  ['tw', 'Twi', 'Twi'],
  ['wo', 'Wolof', 'Wolof'],
  ['xh', 'Xhosa', 'Xhosa'],
  ['yo', 'Yoruba', 'Yoruba'],
  ['zgh', 'Amazighe', 'Amazigh'],
  ['zu', 'Zoulou', 'Zulu'],
];

/** Language options by name; an `extra` code outside the list is kept as it is. */
export function languageOptions(locale: Locale, extra: readonly string[] = []): TagOption[] {
  const known = LANGUAGES.map(([value, fr, en]) => ({ value, label: locale === 'fr' ? fr : en }));
  const unknown = extra
    .filter((code) => !LANGUAGES.some(([value]) => value === code))
    .map((code) => ({ value: code, label: code }));
  return [...known, ...unknown].sort((a, b) => a.label.localeCompare(b.label, locale));
}
