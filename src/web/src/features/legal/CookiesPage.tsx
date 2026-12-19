import { Button } from '@astryxdesign/core/Button';
import { PageHeader } from '../../components/PageHeader';
import { Section } from '../../components/Section';
import { useI18n } from '../../i18n/I18nProvider';
import { openConsentDialog, useConsent } from '../consent/useConsent';
import { DraftNotice } from './LegalText';
import { storedItems } from './storage';
import './legal.css';

function Choice() {
  const { t, locale } = useI18n();
  const consent = useConsent();
  if (!consent) return <p>{t('legal.cookies.choice.none')}</p>;
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'long' }).format(
    new Date(consent.decidedAt),
  );
  return (
    <>
      <p>{t('legal.cookies.choice.date', { date })}</p>
      <ul className="legal-list">
        <li>{t(consent.audience ? 'legal.cookies.audience.yes' : 'legal.cookies.audience.no')}</li>
        <li>{t(consent.feed ? 'legal.cookies.feed.yes' : 'legal.cookies.feed.no')}</li>
      </ul>
    </>
  );
}

/** `/cookies`: the choice, then everything the site stores in the browser. */
export function CookiesPage() {
  const { t } = useI18n();
  return (
    <div className="ui-page legal-page">
      <PageHeader title={t('legal.cookies.title')} lead={t('legal.cookies.lead')} />
      <Section
        title={t('legal.cookies.choice')}
        isPanel
        actions={
          <Button
            label={t('legal.cookies.choice.edit')}
            variant="secondary"
            onClick={openConsentDialog}
          />
        }
      >
        <Choice />
      </Section>
      <Section title={t('legal.cookies.stored')} isPanel>
        <table className="legal-table">
          <thead>
            <tr>
              <th scope="col">{t('legal.cookies.name')}</th>
              <th scope="col">{t('legal.cookies.purpose')}</th>
              <th scope="col">{t('legal.cookies.type')}</th>
            </tr>
          </thead>
          <tbody>
            {storedItems.map((item) => (
              <tr key={item.purpose}>
                <td>
                  {item.names.map((name) => (
                    <code key={name}>{name}</code>
                  ))}
                </td>
                <td>{t(item.purpose)}</td>
                <td>{t(item.type)}</td>
              </tr>
            ))}
            {(['audience', 'feed'] as const).map((purpose) => (
              <tr key={purpose}>
                <td>{t(`consent.${purpose}`)}</td>
                <td>{t(`legal.cookies.${purpose}`)}</td>
                <td>{t('legal.cookies.optional')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>
      <p className="legal-note">{t('legal.cookies.noAds')}</p>
      <DraftNotice />
    </div>
  );
}
