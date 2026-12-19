import { Button } from '@astryxdesign/core/Button';
import { Heading } from '@astryxdesign/core/Heading';
import { Icon } from '@astryxdesign/core/Icon';
import { Link } from '@astryxdesign/core/Link';
import { TextInput } from '@astryxdesign/core/TextInput';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useState } from 'react';
import type { components } from '../../api/schema';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { SearchIcon } from '../../components/icons';
import { List, ListRow } from '../../components/List';
import { LoadingState } from '../../components/LoadingState';
import { PageHeader } from '../../components/PageHeader';
import { useI18n } from '../../i18n/I18nProvider';
import { AskAssistant } from '../assistant/AskAssistant';
import { searchGroups } from './hits';
import { isSearchable, normalizeQuery, searchQuery } from './searchQuery';
import './search.css';

type SearchResults = components['schemas']['SearchResults'];
type SearchHit = components['schemas']['SearchHit'];

function SearchForm({ initial }: { initial: string }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [value, setValue] = useState(initial);
  const submit = () => {
    const q = normalizeQuery(value);
    void navigate({ to: '/recherche', search: q ? { q } : {} });
  };
  return (
    <form
      role="search"
      className="srch-form"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <span className="srch-field">
        <TextInput
          type="search"
          label={t('search.label')}
          isLabelHidden
          placeholder={t('search.placeholder')}
          startIcon={<Icon icon="search" />}
          value={value}
          onChange={setValue}
          htmlName="q"
          enterKeyHint="search"
          autoComplete="off"
          width="100%"
        />
      </span>
      {/* The field takes the free width; the button keeps its full label. */}
      <span className="no-shrink">
        <Button type="submit" variant="primary" label={t('search.submit')} />
      </span>
    </form>
  );
}

/** Tags of the demo data, so a suggestion always finds something (no counts: none are served). */
const topics = ['mobile-money', 'webhooks', 'ussd', 'sms', 'api', 'go', 'python'] as const;

/** No query yet (prototype `recherche.html`): a heading, one line and topic chips, left-aligned. */
function Start() {
  const { t } = useI18n();
  return (
    <section className="srch-start" aria-labelledby="search-start-h">
      <Heading level={2} id="search-start-h">
        {t('search.start.title')}
      </Heading>
      <p>{t('search.start.body')}</p>
      <ul className="srch-topics" aria-label={t('search.topics')}>
        {topics.map((topic) => (
          <li key={topic}>
            <Link href={`/recherche?q=${topic}`} className="srch-topic">
              {topic}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** One hit as a shared dense row: the title link and the plain-text snippet. */
function Hit({ hit, href }: { hit: SearchHit; href: string }) {
  const { locale } = useI18n();
  const lang = hit.lang && hit.lang !== locale ? hit.lang : undefined;
  return <ListRow title={hit.title} href={href} lang={lang} excerpt={hit.snippet || undefined} />;
}

function Results({ q, data }: { q: string; data: SearchResults }) {
  const { t } = useI18n();
  const groups = searchGroups.flatMap(({ name, label, icon, path }) => {
    const group = data.groups[name];
    return group && group.items.length > 0 ? [{ name, label, icon, path, group }] : [];
  });
  if (groups.length === 0) {
    return (
      <EmptyState
        icon={SearchIcon}
        title={t('search.none.title', { q })}
        description={t('search.none.body')}
        actions={
          <Button
            variant="primary"
            label={t('search.none.ask')}
            href={`/solve?title=${encodeURIComponent(q)}`}
          />
        }
      />
    );
  }
  return (
    <div className="srch-groups">
      {groups.map(({ name, label, icon, path, group }) => (
        <section key={name} className="srch-section" aria-labelledby={`search-group-${name}`}>
          <div className="srch-head">
            <Icon icon={icon} color="secondary" />
            <Heading level={2} id={`search-group-${name}`}>
              {t(label)}
            </Heading>
            {/* A count only when it is the whole group: with more results it would be false. */}
            {group.has_more ? null : (
              <span className="srch-count">{String(group.items.length)}</span>
            )}
          </div>
          <List label={t(label)}>
            {group.items.map((hit) => (
              <Hit key={hit.id} hit={hit} href={path(hit.id)} />
            ))}
          </List>
          {group.has_more ? <p className="srch-more">{t('search.more')}</p> : null}
        </section>
      ))}
    </div>
  );
}

function Outcome({ q }: { q: string }) {
  const query = useQuery(searchQuery(q));
  if (query.isPending) return <LoadingState />;
  if (query.isError) {
    return (
      <ErrorState
        error={query.error}
        title="search.error.title"
        onRetry={() => void query.refetch()}
      />
    );
  }
  return <Results q={q} data={query.data} />;
}

/**
 * The site search page: the query lives in the URL (`q`), a query under the minimum length is explained instead of
 * sent, and a searchable one shows the grouped results with a line that opens the assistant with that question.
 */
export function SearchPage() {
  const { t } = useI18n();
  const { q: rawQ } = useSearch({ strict: false });
  const q = normalizeQuery(rawQ ?? '');
  const searchable = q !== '' && isSearchable(q);
  return (
    <div className="srch-page">
      <PageHeader title={searchable ? t('search.results.title', { q }) : t('search.title')} />
      <SearchForm key={q} initial={q} />
      {q === '' ? (
        <Start />
      ) : !searchable ? (
        <EmptyState
          icon={SearchIcon}
          title={t('search.short.title')}
          description={t('search.short.body')}
        />
      ) : (
        <>
          <AskAssistant question={q} label={t('assistant.ask.q', { q })} />
          <Outcome q={q} />
        </>
      )}
    </div>
  );
}
