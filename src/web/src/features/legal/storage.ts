import type { MessageKey } from '../../i18n/messages';

/** One row of « Ce qui est enregistré ». */
export interface StoredItem {
  /** Cookies (deployed name) and localStorage keys; a final `*` stands for a page name. */
  names: readonly string[];
  purpose: MessageKey;
  type: MessageKey;
}

/**
 * Everything the site stores in the browser. `storage.test.ts` compares it with the code of the
 * site and of the server: add the row with the cookie or the key.
 */
export const storedItems: readonly StoredItem[] = [
  {
    names: ['__Host-tiseo_session'],
    purpose: 'legal.cookies.session',
    type: 'legal.cookies.necessary',
  },
  { names: ['__Host-tiseo_csrf'], purpose: 'legal.cookies.csrf', type: 'legal.cookies.necessary' },
  { names: ['tiseo.consent'], purpose: 'legal.cookies.consent', type: 'legal.cookies.device' },
  {
    names: ['tiseo.theme', 'tiseo.locale'],
    purpose: 'legal.cookies.preferences',
    type: 'legal.cookies.device',
  },
  {
    names: ['tiseo.view.*'],
    purpose: 'legal.cookies.layout',
    type: 'legal.cookies.device',
  },
  {
    names: ['tiseo.djeliWelcomed'],
    purpose: 'legal.cookies.welcome',
    type: 'legal.cookies.device',
  },
  {
    names: ['tiseo.trade'],
    purpose: 'legal.cookies.trade',
    type: 'legal.cookies.device',
  },
];
