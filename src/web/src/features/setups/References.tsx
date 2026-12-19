import { Section } from '../../components/Section';
import { useI18n } from '../../i18n/I18nProvider';
import { Outside } from '../industry/Outside';
import { subjectsOf, Weave } from '../landing/weave';

/** Public repositories to start from. No count of stars or anything else that ages. */
const references = [
  { repository: 'anthropics/skills', about: 'anthropic', kind: 'skills', tags: ['agents'] },
  { repository: 'obra/superpowers', about: 'superpowers', kind: 'method', tags: ['open-source'] },
  { repository: 'github/spec-kit', about: 'speckit', kind: 'method', tags: ['open-source'] },
  { repository: 'modelcontextprotocol/servers', about: 'mcp', kind: 'mcp', tags: ['api'] },
  { repository: 'github/awesome-copilot', about: 'copilot', kind: 'mixed', tags: ['typescript'] },
  { repository: 'wshobson/agents', about: 'wshobson', kind: 'agents', tags: ['ia'] },
  {
    repository: 'PatrickJS/awesome-cursorrules',
    about: 'cursor',
    kind: 'rules',
    tags: ['securite'],
  },
  { repository: 'agentsmd/agents.md', about: 'agentsmd', kind: 'rules', tags: ['securite'] },
] as const;

/** « Pour partir d’une base connue »: plain links out of the site, nothing is read from these repositories. */
export function References() {
  const { t } = useI18n();
  return (
    <Section title={t('setups.refs.title')}>
      <ul className="ui-list" aria-label={t('setups.refs.title')}>
        {references.map(({ repository, about, kind, tags }) => (
          <li key={repository} className="ui-row has-lead">
            <div className="ui-row-lead">
              <span className="setups-tile" aria-hidden="true">
                <Weave name={repository} subjects={subjectsOf(tags)} width={168} height={126} />
              </span>
            </div>
            <div className="ui-row-main">
              <h3 className="ui-row-title">
                <Outside href={`https://github.com/${repository}`} className="ui-row-link">
                  {repository}
                </Outside>
              </h3>
              <p className="ui-row-excerpt">{t(`setups.refs.${about}`)}</p>
              <div className="ui-meta">
                <span className="setups-tag">{t(`setups.refs.kind.${kind}`)}</span>
              </div>
            </div>
          </li>
        ))}
      </ul>
      <p className="setups-note">{t('setups.refs.note')}</p>
    </Section>
  );
}
