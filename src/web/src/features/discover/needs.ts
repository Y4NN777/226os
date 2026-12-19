import type { TopicFamily } from '../../components/tagOptions';
import { isCategoryCode, type CategoryCode } from './categories';

/** What a visitor is looking for, in display order. Payment stays last: the catalogue serves every field. */
export const needs = ['ai', 'data', 'maps', 'messages', 'tools', 'payment'] as const;
/** One of the needs above, as written in the address. */
export type Need = (typeof needs)[number];

/** The categories of the API behind each need; every category is in exactly one. */
export const needCodes: Readonly<Record<Need, readonly CategoryCode[]>> = {
  ai: ['ai-language', 'ai-models', 'ai-tooling'],
  data: ['ai-datasets', 'open-gov', 'energy-climate'],
  maps: ['maps-addressing', 'logistics'],
  messages: ['sms-ussd', 'chat-messaging'],
  tools: ['dev-tools', 'cloud-hosting'],
  payment: [
    'mobile-money',
    'online-checkout',
    'cross-border',
    'open-finance',
    'e-invoicing',
    'identity-kyc',
  ],
};

/** The colours of the cloth of an entry, by need. */
export const needFamily: Readonly<Record<Need, TopicFamily>> = {
  ai: 'agents',
  data: 'data',
  maps: 'maps',
  messages: 'messaging',
  tools: 'code',
  payment: 'payment',
};

/** The families of the cloth of an entry, from its category: the same on its row and on its page. */
export function familiesOf(category: string): TopicFamily[] {
  const need = needOf(category);
  return need ? [needFamily[need]] : [];
}

/** Tells whether a value of the address is a need. */
export function isNeed(value: unknown): value is Need {
  return needs.some((need) => need === value);
}

/** The need a category belongs to; null for a category this page does not know. */
export function needOf(category: string): Need | null {
  if (!isCategoryCode(category)) return null;
  return needs.find((need) => needCodes[need].includes(category)) ?? null;
}

/** The needs that hold at least one of these categories, in display order. */
export function knownNeeds(categories: readonly string[]): Need[] {
  const present = new Set(categories.map(needOf));
  return needs.filter((need) => present.has(need));
}
