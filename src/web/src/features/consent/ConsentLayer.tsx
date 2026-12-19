import { Button } from '@astryxdesign/core/Button';
import { Dialog } from '@astryxdesign/core/Dialog';
import { Heading } from '@astryxdesign/core/Heading';
import { Link } from '@astryxdesign/core/Link';
import { Switch } from '@astryxdesign/core/Switch';
import { useEffect, useId, useState } from 'react';
import { useI18n } from '../../i18n/I18nProvider';
import {
  acceptAll,
  forgetRefusedData,
  purposes,
  refuseAll,
  saveConsent,
  type Purpose,
} from './consent';
import { closeConsentDialog, openConsentDialog, useConsent, useConsentDialog } from './useConsent';
import './consent.css';

const SAVED_MS = 2200;

/** The card asked once. Not a modal: the site stays usable, with everything optional off. */
function ConsentCard({ onSaved }: { onSaved: () => void }) {
  const { t } = useI18n();
  const titleId = useId();
  return (
    <section className="consent-card" aria-labelledby={titleId}>
      {/* Not a heading: the card follows every page and is not part of its outline. */}
      <p id={titleId} className="consent-title">
        {t('consent.title')}
      </p>
      <p>
        {t('consent.text')} <Link href="/cookies">{t('consent.more')}</Link>
      </p>
      {/* Refusing and accepting share one variant and size: neither is pushed forward. */}
      <div className="consent-actions">
        <Button
          label={t('consent.refuse')}
          variant="secondary"
          onClick={() => {
            refuseAll();
            onSaved();
          }}
        />
        <Button
          label={t('consent.accept')}
          variant="secondary"
          onClick={() => {
            acceptAll();
            onSaved();
          }}
        />
        <Button label={t('consent.choose')} variant="ghost" onClick={openConsentDialog} />
      </div>
    </section>
  );
}

/** One switch per purpose: the stored choice, or off when there is none. */
function ConsentForm({ onSaved }: { onSaved: () => void }) {
  const { t } = useI18n();
  const consent = useConsent();
  const [choice, setChoice] = useState<Record<Purpose, boolean>>({
    audience: consent?.audience ?? false,
    feed: consent?.feed ?? false,
  });
  return (
    <form
      className="consent-form"
      onSubmit={(event) => {
        event.preventDefault();
        saveConsent(choice);
        closeConsentDialog();
        onSaved();
      }}
    >
      <Heading level={2}>{t('consent.dialog.title')}</Heading>
      <div className="consent-lines">
        <div className="consent-line">
          <div>
            <b>{t('consent.necessary')}</b>
            <small>{t('consent.necessary.hint')}</small>
          </div>
          <span className="consent-always">{t('consent.necessary.state')}</span>
        </div>
        {purposes.map((purpose) => (
          <div key={purpose} className="consent-line">
            <Switch
              label={t(`consent.${purpose}`)}
              description={t(`consent.${purpose}.hint`)}
              labelPosition="start"
              labelSpacing="spread"
              width="100%"
              value={choice[purpose]}
              onChange={(checked) => {
                setChoice((old) => ({ ...old, [purpose]: checked }));
              }}
            />
          </div>
        ))}
      </div>
      <div className="consent-actions consent-actions-end">
        <Button label={t('consent.cancel')} variant="ghost" onClick={closeConsentDialog} />
        <Button label={t('consent.save')} variant="primary" type="submit" />
      </div>
    </form>
  );
}

/**
 * The cookie card, its dialog and the short confirmation, drawn once for the whole site (router
 * root), so the landing and the account pages have them as well.
 */
export function ConsentLayer() {
  const { t } = useI18n();
  const consent = useConsent();
  const isOpen = useConsentDialog();
  const [savedAt, setSavedAt] = useState<number | null>(null);

  // A choice that ran out, or a new version of it, also ends what it had allowed.
  useEffect(forgetRefusedData, []);

  useEffect(() => {
    if (savedAt === null) return;
    const timer = setTimeout(() => {
      setSavedAt(null);
    }, SAVED_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [savedAt]);

  const onSaved = () => {
    setSavedAt(Date.now());
  };

  return (
    <>
      {consent ? null : <ConsentCard onSaved={onSaved} />}
      <Dialog
        isOpen={isOpen}
        onOpenChange={closeConsentDialog}
        purpose="form"
        width={560}
        aria-label={t('consent.dialog.title')}
      >
        {isOpen ? <ConsentForm onSaved={onSaved} /> : null}
      </Dialog>
      <div role="status" className="consent-saved">
        {savedAt === null ? null : <span>{t('consent.saved')}</span>}
      </div>
    </>
  );
}
