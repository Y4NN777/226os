import type { Locale } from '../i18n/messages';
import type { TagOption } from './TagField';
import type { TechLogo } from './techLogos';

/**
 * One colour per family of subjects, the same everywhere a subject is drawn (tags, woven covers).
 * Each one keeps 3:1 on the light surface; the label always says what the colour means.
 */
export const FAMILY_COLORS = {
  payment: '#a85a18',
  messaging: '#2a6cb0',
  maps: '#1a7a70',
  api: '#4d721d',
  security: '#b23a2c',
  code: '#8f3d74',
  agents: '#5246a8',
  field: '#7d640f',
  data: '#1d6a8a',
  blockchain: '#5a4fb0',
  devices: '#96501f',
  infrastructure: '#46606e',
} as const;
/** A family of subjects: it gives a tag its colour. */
export type TopicFamily = keyof typeof FAMILY_COLORS;

/** What the interface knows about a tag, a skill or a technology. */
export interface Topic {
  fr: string;
  en: string;
  family: TopicFamily;
  /** Only for a technology that has its own mark; `agents` carries the one of AGENTS.md. */
  logo?: TechLogo;
}

/**
 * The known tags, by the slug the API stores: the one list for labels, families, logos and
 * suggestions. Every one is also in the database (migrations that insert into `tags`), so the skills
 * of a profile accept it; `vocabulary.test.ts` fails when the two differ. A new subject needs both.
 */
const TOPICS: Readonly<Record<string, Topic>> = {
  accessibilite: { fr: 'Accessibilité', en: 'Accessibility', family: 'code' },
  agents: { fr: 'Agents IA', en: 'AI agents', family: 'agents', logo: 'agentsmd' },
  agriculture: { fr: 'Agriculture', en: 'Agriculture', family: 'field' },
  android: { fr: 'Android', en: 'Android', family: 'devices' },
  angular: { fr: 'Angular', en: 'Angular', family: 'code' },
  ansible: { fr: 'Ansible', en: 'Ansible', family: 'infrastructure' },
  api: { fr: 'API', en: 'API', family: 'api' },
  arduino: { fr: 'Arduino', en: 'Arduino', family: 'devices' },
  auth: { fr: 'Authentification', en: 'Authentication', family: 'security' },
  bash: { fr: 'Bash', en: 'Bash', family: 'code' },
  bitcoin: { fr: 'Bitcoin', en: 'Bitcoin', family: 'blockchain' },
  blockchain: { fr: 'Blockchain', en: 'Blockchain', family: 'blockchain' },
  c: { fr: 'C', en: 'C', family: 'code' },
  'c++': { fr: 'C++', en: 'C++', family: 'code' },
  cartographie: { fr: 'Cartographie', en: 'Mapping', family: 'maps' },
  'ci-cd': { fr: 'CI/CD', en: 'CI/CD', family: 'infrastructure' },
  cloud: { fr: 'Cloud', en: 'Cloud', family: 'infrastructure' },
  cors: { fr: 'CORS', en: 'CORS', family: 'security' },
  cryptographie: { fr: 'Cryptographie', en: 'Cryptography', family: 'security' },
  css: { fr: 'CSS', en: 'CSS', family: 'code' },
  data: { fr: 'Data science', en: 'Data science', family: 'data' },
  django: { fr: 'Django', en: 'Django', family: 'code' },
  docker: { fr: 'Docker', en: 'Docker', family: 'infrastructure', logo: 'docker' },
  documentation: { fr: 'Documentation', en: 'Documentation', family: 'field' },
  donnees: { fr: 'Données ouvertes', en: 'Open data', family: 'data' },
  education: { fr: 'Éducation', en: 'Education', family: 'field' },
  electronique: { fr: 'Électronique', en: 'Electronics', family: 'devices' },
  embarque: { fr: 'Embarqué', en: 'Embedded', family: 'devices' },
  equipe: { fr: 'Équipes', en: 'Teams', family: 'field' },
  esp32: { fr: 'ESP32', en: 'ESP32', family: 'devices' },
  ethereum: { fr: 'Ethereum', en: 'Ethereum', family: 'blockchain' },
  evaluation: { fr: 'Évaluation', en: 'Evaluation', family: 'agents' },
  fastapi: { fr: 'FastAPI', en: 'FastAPI', family: 'code' },
  flutter: { fr: 'Flutter', en: 'Flutter', family: 'devices' },
  geodonnees: { fr: 'Géodonnées', en: 'Geodata', family: 'maps' },
  git: { fr: 'Git', en: 'Git', family: 'code', logo: 'git' },
  go: { fr: 'Go', en: 'Go', family: 'code', logo: 'go' },
  hmac: { fr: 'HMAC', en: 'HMAC', family: 'security' },
  html: { fr: 'HTML', en: 'HTML', family: 'code' },
  ia: { fr: 'Intelligence artificielle', en: 'Artificial intelligence', family: 'agents' },
  infra: { fr: 'Infrastructure', en: 'Infrastructure', family: 'infrastructure' },
  ios: { fr: 'iOS', en: 'iOS', family: 'devices' },
  iot: { fr: 'Objets connectés', en: 'Internet of things', family: 'devices' },
  java: { fr: 'Java', en: 'Java', family: 'code' },
  javascript: { fr: 'JavaScript', en: 'JavaScript', family: 'code' },
  kotlin: { fr: 'Kotlin', en: 'Kotlin', family: 'code' },
  kubernetes: { fr: 'Kubernetes', en: 'Kubernetes', family: 'infrastructure' },
  langues: { fr: 'Langues', en: 'Languages', family: 'agents' },
  laravel: { fr: 'Laravel', en: 'Laravel', family: 'code' },
  linux: { fr: 'Linux', en: 'Linux', family: 'infrastructure', logo: 'linux' },
  llm: { fr: 'LLM', en: 'LLM', family: 'agents' },
  logistique: { fr: 'Logistique', en: 'Logistics', family: 'maps' },
  mcp: { fr: 'MCP', en: 'MCP', family: 'agents', logo: 'mcp' },
  mobile: { fr: 'Mobile', en: 'Mobile', family: 'devices' },
  'mobile-money': { fr: 'Mobile money', en: 'Mobile money', family: 'payment' },
  mysql: { fr: 'MySQL', en: 'MySQL', family: 'data' },
  'next.js': { fr: 'Next.js', en: 'Next.js', family: 'code' },
  'node.js': { fr: 'Node.js', en: 'Node.js', family: 'code' },
  observabilite: { fr: 'Observabilité', en: 'Observability', family: 'infrastructure' },
  'open-source': { fr: 'Open source', en: 'Open source', family: 'field' },
  openapi: { fr: 'OpenAPI', en: 'OpenAPI', family: 'api', logo: 'openapi' },
  paiements: { fr: 'Paiements', en: 'Payments', family: 'payment' },
  pandas: { fr: 'pandas', en: 'pandas', family: 'data' },
  pentest: { fr: 'Tests d’intrusion', en: 'Penetration testing', family: 'security' },
  php: { fr: 'PHP', en: 'PHP', family: 'code' },
  postgresql: { fr: 'PostgreSQL', en: 'PostgreSQL', family: 'data', logo: 'postgresql' },
  python: { fr: 'Python', en: 'Python', family: 'code', logo: 'python' },
  pytorch: { fr: 'PyTorch', en: 'PyTorch', family: 'agents' },
  r: { fr: 'R', en: 'R', family: 'data' },
  rag: {
    fr: 'Génération augmentée (RAG)',
    en: 'Retrieval augmented generation (RAG)',
    family: 'agents',
  },
  react: { fr: 'React', en: 'React', family: 'code', logo: 'react' },
  'react-native': { fr: 'React Native', en: 'React Native', family: 'devices' },
  reseau: { fr: 'Réseau instable', en: 'Unstable networks', family: 'api' },
  rust: { fr: 'Rust', en: 'Rust', family: 'code' },
  sante: { fr: 'Santé', en: 'Health', family: 'field' },
  securite: { fr: 'Sécurité', en: 'Security', family: 'security' },
  'smart-contracts': { fr: 'Contrats intelligents', en: 'Smart contracts', family: 'blockchain' },
  sms: { fr: 'SMS', en: 'SMS', family: 'messaging' },
  solidity: { fr: 'Solidity', en: 'Solidity', family: 'blockchain' },
  sql: { fr: 'SQL', en: 'SQL', family: 'data' },
  statistiques: { fr: 'Statistiques', en: 'Statistics', family: 'data' },
  swift: { fr: 'Swift', en: 'Swift', family: 'code' },
  systemes: { fr: 'Systèmes', en: 'Systems', family: 'infrastructure' },
  terraform: { fr: 'Terraform', en: 'Terraform', family: 'infrastructure' },
  tests: { fr: 'Tests', en: 'Testing', family: 'code' },
  transport: { fr: 'Transport', en: 'Transport', family: 'maps' },
  typescript: { fr: 'TypeScript', en: 'TypeScript', family: 'code', logo: 'typescript' },
  ussd: { fr: 'USSD', en: 'USSD', family: 'messaging' },
  'vie-privee': { fr: 'Vie privée', en: 'Privacy', family: 'security' },
  vision: { fr: 'Vision par ordinateur', en: 'Computer vision', family: 'agents' },
  visualisation: { fr: 'Visualisation de données', en: 'Data visualisation', family: 'data' },
  vue: { fr: 'Vue.js', en: 'Vue.js', family: 'code' },
  web: { fr: 'Web', en: 'Web', family: 'api' },
  webhooks: { fr: 'Webhooks', en: 'Webhooks', family: 'api' },
};

/** Other spellings people use for the same subject; they share its label, never a second entry. */
const ALIASES: Readonly<Record<string, string>> = {
  accessibility: 'accessibilite',
  ai: 'ia',
  cpp: 'c++',
  cryptography: 'cryptographie',
  'data-science': 'data',
  electronics: 'electronique',
  embedded: 'embarque',
  golang: 'go',
  health: 'sante',
  'internet-of-things': 'iot',
  languages: 'langues',
  maps: 'cartographie',
  nextjs: 'next.js',
  nodejs: 'node.js',
  observability: 'observabilite',
  'open-data': 'donnees',
  payments: 'paiements',
  postgres: 'postgresql',
  privacy: 'vie-privee',
  reactnative: 'react-native',
  security: 'securite',
  'smart-contract': 'smart-contracts',
  statistics: 'statistiques',
  'vue.js': 'vue',
};

/** Every subject the platform knows, as stored. */
export const TOPIC_SLUGS: readonly string[] = Object.keys(TOPICS);

/** What is known about a tag; undefined for one that nobody described here. */
export function topicOf(slug: string): Topic | undefined {
  const key = slug.toLowerCase();
  const name = Object.hasOwn(ALIASES, key) ? (ALIASES[key] ?? key) : key;
  return Object.hasOwn(TOPICS, name) ? TOPICS[name] : undefined;
}

/** The readable name of a tag; an unknown one stays as its author wrote it. */
export function topicLabel(slug: string, locale: Locale): string {
  return topicOf(slug)?.[locale] ?? slug;
}

/** The known tags as options for `TagField`; the label is the slug itself. */
export const tagOptions: readonly TagOption[] = TOPIC_SLUGS.map((tag) => ({
  value: tag,
  label: tag,
}));

/** The same options under their readable names. */
export function topicOptions(locale: Locale): TagOption[] {
  return TOPIC_SLUGS.map((slug) => ({ value: slug, label: topicLabel(slug, locale) }));
}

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
