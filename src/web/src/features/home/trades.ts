import { useState } from 'react';
import { readStorage, writeStorage } from '../../app/storage';
import type { TopicFamily } from '../../components/tagOptions';
import type { MessageKey } from '../../i18n/messages';
import { subjectsOf } from '../landing/weave';

/** A field of work: the tags that belong to it, and problems of that field to start from. */
interface Trade {
  id: string;
  label: MessageKey;
  tags: readonly string[];
  examples: readonly MessageKey[];
}

/** The choices under the greeting. */
export const trades = [
  {
    id: 'ai',
    label: 'feed.trade.ai',
    tags: ['ia', 'agents', 'llm', 'mcp', 'rag', 'evaluation', 'langues', 'vision', 'pytorch'],
    examples: ['feed.ex.language', 'feed.ex.review', 'feed.ex.agents'],
  },
  {
    id: 'data',
    label: 'feed.trade.data',
    tags: [
      'data',
      'donnees',
      'statistiques',
      'visualisation',
      'python',
      'r',
      'sql',
      'pandas',
      'postgresql',
      'mysql',
    ],
    examples: ['feed.ex.field', 'feed.ex.language'],
  },
  {
    id: 'blockchain',
    label: 'feed.trade.blockchain',
    tags: ['blockchain', 'smart-contracts', 'solidity', 'ethereum', 'bitcoin', 'cryptographie'],
    examples: ['feed.ex.contract', 'feed.ex.secret'],
  },
  {
    id: 'web',
    label: 'feed.trade.web',
    tags: [
      'web',
      'api',
      'webhooks',
      'openapi',
      'accessibilite',
      'html',
      'css',
      'javascript',
      'typescript',
      'react',
      'vue',
      'angular',
      'next.js',
      'node.js',
      'php',
      'laravel',
      'django',
      'fastapi',
    ],
    examples: ['feed.ex.review', 'feed.ex.webhooks'],
  },
  {
    id: 'mobile',
    label: 'feed.trade.mobile',
    tags: ['mobile', 'android', 'ios', 'flutter', 'react-native', 'kotlin', 'swift'],
    examples: ['feed.ex.offline', 'feed.ex.secret'],
  },
  {
    id: 'embedded',
    label: 'feed.trade.embedded',
    tags: ['embarque', 'iot', 'electronique', 'systemes', 'arduino', 'esp32', 'c', 'c++'],
    examples: ['feed.ex.devices', 'feed.ex.secret'],
  },
  {
    id: 'security',
    label: 'feed.trade.security',
    tags: ['securite', 'auth', 'cryptographie', 'vie-privee', 'pentest', 'cors', 'hmac'],
    examples: ['feed.ex.secret', 'feed.ex.injection'],
  },
  {
    id: 'infrastructure',
    label: 'feed.trade.infrastructure',
    tags: [
      'infra',
      'cloud',
      'systemes',
      'reseau',
      'docker',
      'kubernetes',
      'linux',
      'ci-cd',
      'terraform',
      'ansible',
      'observabilite',
    ],
    examples: ['feed.ex.cloud', 'feed.ex.devices'],
  },
] as const satisfies readonly Trade[];

/** A trade, as the device keeps it. */
export type TradeId = (typeof trades)[number]['id'];

/** The examples before any choice: several fields, so that nobody feels the site is for somebody else. */
const anyExamples = ['feed.ex.field', 'feed.ex.contract', 'feed.ex.review'] as const;

const STORAGE_KEY = '226os.trade';

const tradeOf = (id: string | null): Trade | undefined => trades.find((trade) => trade.id === id);

/** The problems offered under the field, for the chosen trade or for everybody. */
export function examplesFor(id: TradeId | null): readonly MessageKey[] {
  return tradeOf(id)?.examples ?? anyExamples;
}

/** The subjects woven beside the question: those of the trade, or the cloth of the site. */
export function subjectsOfTrade(id: TradeId | null): readonly TopicFamily[] {
  return subjectsOf(tradeOf(id)?.tags ?? []).slice(0, 3);
}

/**
 * What belongs to the trade first, the rest after, each part in its own order. Nothing is removed; without a trade the
 * list is returned as it is.
 */
export function byTrade<T>(
  id: TradeId | null,
  items: readonly T[],
  tagsOf: (item: T) => readonly string[],
): readonly T[] {
  const trade = tradeOf(id);
  if (!trade) return items;
  const belongs = (item: T) => tagsOf(item).some((tag) => trade.tags.includes(tag));
  return [...items.filter(belongs), ...items.filter((item) => !belongs(item))];
}

/** The chosen trade, remembered in this browser only: it is never sent to the server. */
export function useTrade() {
  const [trade, setTrade] = useState<TradeId | null>(
    () => trades.find(({ id }) => id === readStorage(STORAGE_KEY))?.id ?? null,
  );
  const choose = (next: TradeId | null) => {
    setTrade(next);
    writeStorage(STORAGE_KEY, next ?? '');
  };
  return [trade, choose] as const;
}
