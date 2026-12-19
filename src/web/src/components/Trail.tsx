import { Link } from '@astryxdesign/core/Link';
import { Fragment } from 'react';
import { useI18n } from '../i18n/I18nProvider';
import './reading.css';

/**
 * The way back above a title: links only. The title right below already names the page, so
 * it is not repeated here.
 */
export function Trail({ steps }: { steps: readonly { label: string; href: string }[] }) {
  const { t } = useI18n();
  return (
    <nav className="read-trail" aria-label={t('shell.breadcrumbs')}>
      {steps.map((step, index) => (
        <Fragment key={step.href}>
          {index > 0 ? <span aria-hidden="true">/</span> : null}
          <Link href={step.href} color="inherit">
            {step.label}
          </Link>
        </Fragment>
      ))}
    </nav>
  );
}
