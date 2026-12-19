import { PlusIcon } from '../../components/icons';
import { fold } from '../../components/TagField';
import { topicLabel, topicOptions } from '../../components/tagOptions';
import { useI18n } from '../../i18n/I18nProvider';
import type { Locale } from '../../i18n/messages';
import { MAX_TAGS } from './validate';

/* At most this many suggestions are shown at once. */
const MAX_SUGGESTIONS = 4;

/** Words that name a tag without spelling it. */
const HINTS: Readonly<Record<string, RegExp>> = {
  webhooks: /\bwebhook/,
  securite: /\b(signature|hmac|csrf|jwt|chiffr|encrypt)/,
  paiements: /\b(paiement|payment|rembours|refund)/,
  'mobile-money': /\b(mobile money|orange money|moov money|wave|mtn)\b/,
  postgresql: /\bpostgres/,
  typescript: /```(ts|typescript)\b/,
  python: /```py|\b(flask|django|fastapi)\b/,
  agents: /\bagents? (ia|ai)\b|\bagentique/,
  'node.js': /\b(node|express)\b/,
  tests: /\btests? (unitaires?|e2e)|\bunit tests?/,
};

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Tags the text names, by identifier, in the order of the shared list. Short ones (go, api) need the exact word. */
export function suggestTags(text: string, chosen: readonly string[], locale: Locale): string[] {
  const folded = fold(text);
  return topicOptions(locale)
    .map((option) => option.value)
    .filter((tag) => !chosen.includes(tag))
    .filter(
      (tag) =>
        HINTS[tag]?.test(folded) ??
        new RegExp(`(^|[^a-z0-9])${escape(tag.replace(/-/g, ' '))}($|[^a-z0-9])`).test(folded),
    )
    .slice(0, MAX_SUGGESTIONS);
}

/** Offers up to four tags the draft text seems to name, as add buttons; nothing when the tag limit is reached. */
export function SuggestedTags({
  text,
  chosen,
  onAdd,
}: {
  text: string;
  chosen: readonly string[];
  onAdd: (tag: string) => void;
}) {
  const { t, locale } = useI18n();
  const tags = chosen.length < MAX_TAGS ? suggestTags(text, chosen, locale) : [];
  if (tags.length === 0) return null;
  return (
    <ul className="solve-suggested" aria-label={t('solve.tags.suggested')}>
      {tags.map((tag) => (
        <li key={tag}>
          <button
            type="button"
            aria-label={t('solve.tags.add', { tag: topicLabel(tag, locale) })}
            onClick={() => {
              onAdd(tag);
            }}
          >
            <PlusIcon />
            {topicLabel(tag, locale)}
          </button>
        </li>
      ))}
    </ul>
  );
}
