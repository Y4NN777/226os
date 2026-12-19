import { trades, type TradeId } from '../home/trades';

/** The professions of the home, plus two that cut across them. */
export const professions = [
  ...trades.map(({ id }) => id),
  'architecture',
  'africa',
] as readonly Profession[];
/** What a source is listed under. The last two are not trades, so nobody can choose them on the home. */
export type Profession = TradeId | 'architecture' | 'africa';

/** The languages the list covers, in the order of the filter. */
export const sourceLangs = ['fr', 'en'] as const;
/** The main language of a site, not every language it is translated into. */
export type SourceLang = (typeof sourceLangs)[number];

/** A place worth knowing: a plain link to its home page. Nothing is read from it (ADR-0020, part C). */
export interface Source {
  name: string;
  /** The home page, never the feed. */
  url: string;
  lang: SourceLang;
  /** The first one is where it is listed when no profession is chosen. */
  professions: readonly [Profession, ...Profession[]];
  /** What one finds there, from what the site says of itself. No figure, no praise. */
  about: Record<SourceLang, string>;
  /** Only for an African media that names its country. */
  country?: string;
}

function source(
  name: string,
  url: string,
  lang: SourceLang,
  of: Source['professions'],
  fr: string,
  en: string,
  country?: string,
): Source {
  return { name, url, lang, professions: of, about: { fr, en }, ...(country ? { country } : {}) };
}

/**
 * The curated list. The sentences come from the description, the about page or the feed of each site, read on
 * 2026-12-19; a site that did not answer that day is described by its public repository or by what its name says.
 */
export const sources: readonly Source[] = [
  // AI
  source(
    'Deep Learning Indaba',
    'https://deeplearningindaba.com/',
    'en',
    ['ai', 'africa'],
    'Une organisation qui veut renforcer l’apprentissage automatique et l’IA en Afrique, et ses rencontres.',
    'An organisation that works to strengthen machine learning and AI in Africa, and its gatherings.',
  ),
  source(
    'Masakhane',
    'https://www.masakhane.io/',
    'en',
    ['ai', 'africa'],
    'Une communauté de recherche sur le traitement des langues africaines, menée par des Africains.',
    'A research community on language processing for African languages, led by Africans.',
  ),
  source(
    'Hugging Face',
    'https://huggingface.co/blog',
    'en',
    ['ai', 'data'],
    'Des articles de l’équipe et de la communauté sur les modèles et les outils d’IA ouverts.',
    'Articles by the team and the community on open AI models and tools.',
  ),
  source(
    'Latent Space',
    'https://www.latent.space/',
    'en',
    ['ai'],
    'Des entretiens techniques et des guides pratiques pour les ingénieurs qui construisent avec l’IA.',
    'Technical conversations and practical guides for engineers building with AI.',
  ),
  source(
    'Simon Willison',
    'https://simonwillison.net/',
    'en',
    ['ai', 'security'],
    'Le blog d’un développeur open source sur les modèles de langage, les agents et leur sécurité.',
    'The blog of an open source developer on language models, agents and their security.',
  ),
  source(
    'BAIR Blog',
    'https://bair.berkeley.edu/blog/',
    'en',
    ['ai'],
    'Les chercheurs en IA de Berkeley y expliquent leurs résultats à un public large.',
    'AI researchers at Berkeley explain their results to a general audience.',
  ),

  // Data
  source(
    'Code for Africa',
    'https://codeforafrica.org/',
    'en',
    ['data', 'africa'],
    'Un réseau africain de laboratoires de technologie civique et de journalisme de données.',
    'An African network of civic technology and data journalism labs.',
  ),
  source(
    'Zindi',
    'https://zindi.world/',
    'en',
    ['data', 'ai', 'africa'],
    'Des défis de science des données et d’IA, sur une plateforme née en Afrique.',
    'Data science and AI challenges, on a platform born in Africa.',
  ),
  source(
    'Data Engineering Weekly',
    'https://www.dataengineeringweekly.com/',
    'en',
    ['data'],
    'Une lettre hebdomadaire sur l’ingénierie des données.',
    'A weekly newsletter on data engineering.',
  ),
  source(
    'DuckDB',
    'https://duckdb.org/',
    'en',
    ['data'],
    'Le site d’une base de données analytique SQL open source, avec sa documentation et son blog.',
    'The site of an open source analytical SQL database, with its documentation and blog.',
  ),
  source(
    'R Weekly',
    'https://rweekly.org/',
    'en',
    ['data'],
    'Des tutoriels, des ressources et des nouvelles du langage statistique R, réunis par sa communauté.',
    'Tutorials, resources and news of the R statistical language, gathered by its community.',
  ),
  source(
    'Open Knowledge Foundation',
    'https://okfn.org/en/',
    'en',
    ['data'],
    'Une organisation à but non lucratif qui défend un avenir ouvert, juste et durable.',
    'A not-for-profit organisation campaigning for a fair, sustainable and open future.',
  ),
  source(
    'Planet PostgreSQL',
    'https://planet.postgresql.org/',
    'en',
    ['data', 'infrastructure'],
    'Les derniers billets de blog de la communauté PostgreSQL, réunis sur une page.',
    'The latest blog posts of the PostgreSQL community, gathered on one page.',
  ),

  // Blockchain
  source(
    'ethereum.org',
    'https://ethereum.org/fr/',
    'fr',
    ['blockchain'],
    'Un portail sur Ethereum, entretenu avec les contributions de sa communauté.',
    'A portal to Ethereum, maintained with contributions from its community.',
  ),
  source(
    'Bitcoin Optech',
    'https://bitcoinops.org/',
    'en',
    ['blockchain'],
    'Une lettre hebdomadaire, un podcast et des ateliers sur les techniques open source de Bitcoin.',
    'A weekly newsletter, a podcast and workshops on open source techniques for Bitcoin.',
  ),
  source(
    'Ethereum Foundation Blog',
    'https://blog.ethereum.org/',
    'en',
    ['blockchain'],
    'Le blog de la Fondation Ethereum.',
    'The blog of the Ethereum Foundation.',
  ),
  source(
    'Solidity',
    'https://www.soliditylang.org/',
    'en',
    ['blockchain'],
    'Le site du langage Solidity, conçu pour écrire des contrats intelligents sur Ethereum.',
    'The site of the Solidity language, designed for writing smart contracts on Ethereum.',
  ),
  source(
    'Vitalik Buterin',
    'https://vitalik.eth.limo/',
    'en',
    ['blockchain'],
    'Ses essais sur les blockchains, la cryptographie, l’économie et les mathématiques.',
    'Essays on blockchains, cryptography, economics and mathematics.',
  ),

  // Web
  source(
    'Human Coders News',
    'https://news.humancoders.com/',
    'fr',
    ['web', 'ai', 'infrastructure', 'security'],
    'Des liens sur le développement, l’IA, le DevOps et la sécurité, partagés et résumés par des développeurs.',
    'Links on development, AI, DevOps and security, shared and summed up by developers.',
  ),
  source(
    'Grafikart',
    'https://grafikart.fr/',
    'fr',
    ['web'],
    'Des tutoriels et des formations en vidéo sur le développement web.',
    'Video tutorials and courses on web development.',
  ),
  source(
    'Alsacréations',
    'https://www.alsacreations.com/',
    'fr',
    ['web'],
    'Des actualités et des tutoriels sur HTML, CSS, JavaScript et l’accessibilité.',
    'News and tutorials on HTML, CSS, JavaScript and accessibility.',
  ),
  source(
    'Developpez.com',
    'https://www.developpez.com/',
    'fr',
    ['web', 'data'],
    'Un club de développeurs, avec un forum, des cours et des tutoriels par langage.',
    'A developers’ club, with a forum, courses and tutorials for each language.',
  ),
  source(
    'MDN Web Docs',
    'https://developer.mozilla.org/fr/',
    'fr',
    ['web'],
    'La documentation des technologies web ouvertes, dont HTML, CSS et les API.',
    'Documentation of open web technologies, including HTML, CSS and APIs.',
  ),
  source(
    'web.dev',
    'https://web.dev/',
    'en',
    ['web'],
    'Des conseils pour construire des sites modernes qui marchent dans tous les navigateurs.',
    'Guidance to build modern web experiences that work in any browser.',
  ),
  source(
    'JavaScript Weekly',
    'https://javascriptweekly.com/',
    'en',
    ['web'],
    'Une lettre hebdomadaire avec des nouvelles, des articles et des projets JavaScript.',
    'A weekly newsletter with JavaScript news, articles and projects.',
  ),
  source(
    'Smashing Magazine',
    'https://www.smashingmagazine.com/',
    'en',
    ['web'],
    'Un magazine sur CSS, JavaScript, l’accessibilité, l’expérience utilisateur et le design.',
    'A magazine on CSS, JavaScript, accessibility, user experience and design.',
  ),

  // Mobile
  source(
    'Blog Ippon',
    'https://blog.ippon.fr/',
    'fr',
    ['architecture', 'mobile', 'data', 'infrastructure'],
    'Les consultants d’Ippon y écrivent sur le mobile, les données, le cloud, l’architecture et l’IA.',
    'Consultants at Ippon write about mobile, data, the cloud, architecture and AI.',
  ),
  source(
    'Android Developers Blog',
    'https://android-developers.googleblog.com/',
    'en',
    ['mobile'],
    'Des nouvelles de la plateforme Android, de ses outils et de ses événements.',
    'News on the Android platform, its developer tools and its events.',
  ),
  source(
    'iOS Dev Weekly',
    'https://iosdevweekly.com/',
    'en',
    ['mobile'],
    'Une lettre du vendredi pour qui développe en Swift et pour les plateformes Apple.',
    'A Friday newsletter for Swift and Apple platform developers.',
  ),
  source(
    'Flutter',
    'https://flutter.dev/blog',
    'en',
    ['mobile'],
    'Le blog de Flutter, pour construire des applications natives.',
    'The Flutter blog, for building native apps.',
  ),
  source(
    'React Native',
    'https://reactnative.dev/blog',
    'en',
    ['mobile', 'web'],
    'Les versions et les nouvelles de React Native, par ceux qui y travaillent.',
    'Releases and news of React Native, by the people who work on it.',
  ),
  source(
    'Swift',
    'https://www.swift.org/',
    'en',
    ['mobile'],
    'Le site du langage Swift, avec sa documentation et son blog.',
    'The site of the Swift language, with its documentation and blog.',
  ),
  source(
    'Kotlin',
    'https://blog.jetbrains.com/kotlin/',
    'en',
    ['mobile'],
    'Le blog du langage Kotlin, tenu par JetBrains.',
    'The blog of the Kotlin language, run by JetBrains.',
  ),

  // Embedded
  source(
    'Framboise 314',
    'https://www.framboise314.fr/',
    'fr',
    ['embedded'],
    'Un site en français consacré au Raspberry Pi.',
    'A site in French about the Raspberry Pi.',
  ),
  source(
    'Raspberry Pi',
    'https://www.raspberrypi.com/news/',
    'en',
    ['embedded'],
    'Les nouvelles de Raspberry Pi, de l’industrie à la salle de classe.',
    'News from Raspberry Pi, from industry to the classroom.',
  ),
  source(
    'Arduino',
    'https://blog.arduino.cc/',
    'en',
    ['embedded'],
    'Les nouveautés matérielles et logicielles d’Arduino, et des projets de sa communauté.',
    'Hardware and software releases from Arduino, and projects from its community.',
  ),
  source(
    'Hackaday',
    'https://hackaday.com/',
    'en',
    ['embedded'],
    'Chaque jour, des détournements et des montages trouvés sur Internet.',
    'Every day, hacks and builds found around the Internet.',
  ),
  source(
    'Espressif',
    'https://developer.espressif.com/',
    'en',
    ['embedded'],
    'Des articles, des ateliers et des tutoriels sur l’ESP32 et ses outils.',
    'Articles, workshops and tutorials on the ESP32 and its tools.',
  ),
  source(
    'Zephyr',
    'https://www.zephyrproject.org/',
    'en',
    ['embedded'],
    'Le site d’un système temps réel open source pour les appareils embarqués.',
    'The site of an open source real-time operating system for embedded devices.',
  ),

  // Security
  source(
    'CERT-FR',
    'https://cert.cyber.gouv.fr/',
    'fr',
    ['security'],
    'Les alertes et les avis de l’équipe française de réponse aux incidents, rattachée à l’ANSSI.',
    'Alerts and advisories from the French incident response team, part of ANSSI.',
  ),
  source(
    'Zataz',
    'https://www.zataz.com/',
    'fr',
    ['security'],
    'Des actualités sur la cybersécurité et les fuites de données.',
    'News on cybersecurity and data leaks.',
  ),
  source(
    'CIPESA',
    'https://cipesa.org/',
    'en',
    ['security', 'africa'],
    'Un centre qui travaille sur les politiques numériques et la liberté sur Internet en Afrique.',
    'A centre that works on digital policy and Internet freedom in Africa.',
  ),
  source(
    'Krebs on Security',
    'https://krebsonsecurity.com/',
    'en',
    ['security'],
    'Les enquêtes du journaliste Brian Krebs sur la sécurité informatique.',
    'Investigations into computer security by the journalist Brian Krebs.',
  ),
  source(
    'PortSwigger Research',
    'https://portswigger.net/research',
    'en',
    ['security', 'web'],
    'Des recherches sur la sécurité du web, publiées par l’équipe de PortSwigger.',
    'Research on web security, published by the team at PortSwigger.',
  ),
  source(
    'Project Zero',
    'https://projectzero.google/',
    'en',
    ['security'],
    'Une équipe de Google y décrit les failles qu’elle étudie dans les logiciels et le matériel.',
    'A Google team describes the flaws it studies in software and hardware.',
  ),
  source(
    'Schneier on Security',
    'https://www.schneier.com/',
    'en',
    ['security'],
    'Le blog et les essais de Bruce Schneier sur la sécurité.',
    'The blog and essays of Bruce Schneier on security.',
  ),
  source(
    'Trail of Bits',
    'https://blog.trailofbits.com/',
    'en',
    ['security', 'blockchain'],
    'Une société de sécurité y présente ses recherches et ses outils.',
    'A security company presents its research and tools.',
  ),

  // Infrastructure
  source(
    'LinuxFr.org',
    'https://linuxfr.org/',
    'fr',
    ['infrastructure', 'embedded'],
    'L’actualité du logiciel libre et du matériel ouvert, sur un site tenu par des bénévoles.',
    'News on free software and open hardware, on a site run by volunteers.',
  ),
  source(
    'Le Journal du hacker',
    'https://www.journalduhacker.net/',
    'fr',
    ['security', 'web'],
    'Une communauté francophone qui partage et discute des liens sur la technologie et la programmation.',
    'A French-speaking community that shares and discusses links on technology and programming.',
  ),
  source(
    'Kubernetes',
    'https://kubernetes.io/blog/',
    'en',
    ['infrastructure'],
    'Le blog du projet Kubernetes, sur ses versions et son usage.',
    'The blog of the Kubernetes project, on its releases and its use.',
  ),
  source(
    'CNCF',
    'https://www.cncf.io/',
    'en',
    ['infrastructure'],
    'La fondation qui réunit des projets open source du cloud, avec son blog et ses événements.',
    'The foundation that brings together open source cloud projects, with its blog and events.',
  ),
  source(
    'SRE Weekly',
    'https://sreweekly.com/',
    'en',
    ['infrastructure'],
    'Une lettre sur tout ce qui aide à garder un service disponible.',
    'A newsletter on everything that helps keep a service available.',
  ),
  source(
    'LWN.net',
    'https://lwn.net/',
    'en',
    ['infrastructure'],
    'Des nouvelles et des analyses de la communauté Linux et du noyau.',
    'News and opinions from the Linux community and on the kernel.',
  ),

  // Architecture and the trade itself
  source(
    'InfoQ',
    'https://www.infoq.com/fr/',
    'fr',
    ['architecture'],
    'Des actualités et des pratiques du développement logiciel, écrites par des ingénieurs.',
    'News and practices of software development, written by engineers.',
  ),
  source(
    'ByteByteGo',
    'https://blog.bytebytego.com/',
    'en',
    ['architecture'],
    'Une lettre qui explique des systèmes complexes avec des mots simples.',
    'A newsletter that explains complex systems in simple terms.',
  ),
  source(
    'LeadDev',
    'https://leaddev.com/',
    'en',
    ['architecture'],
    'Des articles et des conférences pour qui dirige une équipe technique.',
    'Articles and talks for people who lead engineering teams.',
  ),
  source(
    'The Pragmatic Engineer',
    'https://newsletter.pragmaticengineer.com/',
    'en',
    ['architecture'],
    'Une lettre de Gergely Orosz sur le travail d’ingénieur dans les entreprises technologiques.',
    'A newsletter by Gergely Orosz on engineering work inside technology companies.',
  ),
  source(
    'Martin Fowler',
    'https://martinfowler.com/',
    'en',
    ['architecture'],
    'Des articles sur les modèles et les pratiques qui aident à construire des logiciels.',
    'Articles on patterns and practices that help build software.',
  ),
  source(
    'Stack Overflow Blog',
    'https://stackoverflow.blog/',
    'en',
    ['architecture'],
    'Des essais, des avis et des conseils sur la programmation.',
    'Essays, opinions and advice on computer programming.',
  ),
  source(
    'Hacker News',
    'https://news.ycombinator.com/',
    'en',
    ['architecture'],
    'Des liens proposés et discutés par les lecteurs, sur l’informatique et ce qui éveille la curiosité.',
    'Links submitted and discussed by readers, on computing and whatever feeds curiosity.',
  ),

  // Africa
  source(
    'We Are Tech Africa',
    'https://www.wearetech.africa/',
    'fr',
    ['africa'],
    'Ce que la technologie change pour le développement et l’économie en Afrique.',
    'What technology changes for development and the economy in Africa.',
  ),
  source(
    'CIO Mag',
    'https://cio-mag.com/',
    'fr',
    ['africa'],
    'Des actualités, des analyses et des entretiens sur le numérique africain.',
    'News, analysis and interviews on the digital sector in Africa.',
  ),
  source(
    'Digital Business Africa',
    'https://www.digitalbusiness.africa/',
    'fr',
    ['africa'],
    'Des informations sur les télécoms et le numérique en Afrique.',
    'Information on telecoms and the digital sector in Africa.',
  ),
  source(
    'Socialnetlink',
    'https://www.socialnetlink.org/',
    'fr',
    ['africa'],
    'Des nouvelles du numérique, de l’innovation et des startups, au Sénégal et en Afrique.',
    'News on technology, innovation and startups, in Senegal and in Africa.',
    'SN',
  ),
  source(
    'LeFaso.net',
    'https://lefaso.net/',
    'fr',
    ['africa'],
    'L’actualité du Burkina Faso, avec une rubrique sur les technologies.',
    'News from Burkina Faso, with a section on technology.',
    'BF',
  ),
  source(
    'Next',
    'https://next.ink/',
    'fr',
    ['security', 'infrastructure'],
    'Des actualités, des dossiers et des débats sur l’informatique et le numérique.',
    'News, in-depth articles and debates on computing and digital life.',
  ),
  source(
    'TechCabal',
    'https://techcabal.com/',
    'en',
    ['africa'],
    'Un média consacré à la technologie en Afrique.',
    'A media outlet about technology in Africa.',
  ),
  source(
    'WeeTracker',
    'https://weetracker.com/',
    'en',
    ['africa'],
    'Des enquêtes et des données sur les entreprises et les startups en Afrique.',
    'Reporting and data on business and startups in Africa.',
  ),
  source(
    'ITWeb Africa',
    'https://itweb.africa/',
    'en',
    ['africa'],
    'Des nouvelles, des avis et des webinaires sur l’informatique d’entreprise en Afrique.',
    'News, opinions and webinars on business technology in Africa.',
  ),
  source(
    'Rest of World',
    'https://restofworld.org/',
    'en',
    ['africa'],
    'Un média à but non lucratif sur les effets de la technologie hors des pays occidentaux.',
    'A nonprofit publication on the impact of technology outside the West.',
  ),
];

/** French and African sources open each profession; the order of the list decides the rest. */
const comesFirst = (one: Source) => one.lang === 'fr' || one.professions.includes('africa');

/** The sources of a profession and a language, or all of them. */
export function pick({ profession, lang }: { profession?: Profession; lang?: SourceLang }) {
  const kept = sources.filter(
    (one) => (!profession || one.professions.includes(profession)) && (!lang || one.lang === lang),
  );
  return [...kept.filter(comesFirst), ...kept.filter((one) => !comesFirst(one))];
}

/**
 * Every source once, by profession. The profession chosen on the device opens the page with all of its sources; the
 * others are listed under their first one.
 */
export function byProfession(lang?: SourceLang, first?: Profession | null) {
  const order = first ? [first, ...professions.filter((one) => one !== first)] : professions;
  const all = pick(lang ? { lang } : {});
  return order
    .map((profession) => ({
      profession,
      items: all.filter(
        ({ professions: of }) => (first && of.includes(first) ? first : of[0]) === profession,
      ),
    }))
    .filter(({ items }) => items.length > 0);
}
