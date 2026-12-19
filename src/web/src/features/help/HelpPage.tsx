import { Link } from '@astryxdesign/core/Link';
import { PageHeader } from '../../components/PageHeader';
import { Section } from '../../components/Section';
import { useI18n } from '../../i18n/I18nProvider';
import type { MessageKey } from '../../i18n/messages';
import './help.css';

/** The public tracker: the domain receives no mail, so no address is shown. */
const ISSUES = 'https://github.com/Y4NN777/226os/issues';

/** Only what works today. */
const direct: readonly { href: string; label: MessageKey; hint?: MessageKey }[] = [
  { href: '/mot-de-passe-oublie', label: 'help.password' },
  { href: '/solve#ask', label: 'help.solution' },
  { href: '/discover', label: 'help.report', hint: 'help.report.hint' },
  { href: '/parametres#confidentialite', label: 'help.visibility' },
  { href: '/parametres#donnees', label: 'help.data' },
];

/** `/aide`: the shortest way to what people look for, then how to reach the team. */
export function HelpPage() {
  const { t } = useI18n();
  return (
    <div className="ui-page help-page">
      <PageHeader title={t('help.title')} />
      <Section title={t('help.direct')} isPanel>
        <ul className="help-links">
          {direct.map((item) => (
            <li key={item.label}>
              <Link href={item.href}>{t(item.label)}</Link>
              {item.hint ? <small>{t(item.hint)}</small> : null}
            </li>
          ))}
          <li>
            <b>{t('help.content')}</b>
            <small>{t('help.content.hint')}</small>
          </li>
        </ul>
      </Section>
      <Section title={t('help.team')} isPanel>
        <p>{t('help.team.text')}</p>
        <p>{t('help.team.advice')}</p>
        <p>
          <Link href={ISSUES} isExternalLink newTabLabel={t('shell.newTab')}>
            {t('help.team.link')}
          </Link>
        </p>
      </Section>
    </div>
  );
}
