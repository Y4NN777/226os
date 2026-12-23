import { Link } from '@astryxdesign/core/Link';
import { Section } from '../../components/Section';
import { PageHeader } from '../../components/PageHeader';
import { useI18n } from '../../i18n/I18nProvider';
import type { MessageKey } from '../../i18n/messages';
import './legal.css';

/** Said on every legal page until a lawyer has read them. */
export function DraftNotice() {
  const { t } = useI18n();
  return (
    <p role="note" className="legal-draft">
      <b>{t('legal.draft')}</b> {t('legal.draft.text')}
    </p>
  );
}

interface Part {
  title: MessageKey;
  /** One sentence each; several make a list. */
  lines: readonly MessageKey[];
}

function LegalText({
  title,
  parts,
  links = [],
}: {
  title: MessageKey;
  parts: readonly Part[];
  links?: readonly { href: string; label: MessageKey }[];
}) {
  const { t } = useI18n();
  return (
    <div className="ui-page legal-page">
      <PageHeader title={t(title)} />
      <DraftNotice />
      {parts.map((part) => (
        <Section key={part.title} title={t(part.title)}>
          {part.lines.length > 1 ? (
            <ul className="legal-list">
              {part.lines.map((line) => (
                <li key={line}>{t(line)}</li>
              ))}
            </ul>
          ) : (
            part.lines.map((line) => <p key={line}>{t(line)}</p>)
          )}
        </Section>
      ))}
      {links.length > 0 ? (
        <p className="legal-links">
          {links.map((link) => (
            <Link key={link.href} href={link.href} isStandalone>
              {t(link.label)}
            </Link>
          ))}
        </p>
      ) : null}
    </div>
  );
}

/**
 * `/confidentialite`. Each sentence describes what the code does today. The deletion of an account is
 * switched on per environment (ADR-0019), so the page says what happens in both cases.
 */
export function PrivacyPage() {
  return (
    <LegalText
      title="legal.privacy.title"
      parts={[
        {
          title: 'legal.privacy.keep',
          lines: [
            'legal.privacy.keep.account',
            'legal.privacy.keep.content',
            'legal.privacy.keep.profile',
            'legal.privacy.keep.follows',
            'legal.privacy.keep.notifications',
            'legal.privacy.keep.progress',
            'legal.privacy.keep.reports',
            'legal.privacy.keep.logs',
          ],
        },
        {
          title: 'legal.privacy.public',
          lines: [
            'legal.privacy.public.pseudonym',
            'legal.privacy.public.default',
            'legal.privacy.public.fields',
            'legal.privacy.public.email',
            'legal.privacy.public.directory',
          ],
        },
        { title: 'legal.privacy.ai', lines: ['legal.privacy.ai.sent', 'legal.privacy.ai.kept'] },
        {
          title: 'legal.privacy.github',
          lines: ['legal.privacy.github.directory', 'legal.privacy.github.images'],
        },
        {
          title: 'legal.privacy.rights',
          lines: [
            'legal.privacy.rights.settings',
            'legal.privacy.rights.export',
            'legal.privacy.rights.delete',
            'legal.privacy.rights.stays',
            'legal.privacy.rights.backups',
            'legal.privacy.rights.off',
          ],
        },
        { title: 'legal.todo', lines: ['legal.privacy.todo'] },
      ]}
      links={[
        { href: '/cookies', label: 'legal.privacy.cookies' },
        { href: '/parametres', label: 'legal.privacy.settings' },
      ]}
    />
  );
}

/** `/conditions`. */
export function TermsPage() {
  return (
    <LegalText
      title="legal.terms.title"
      parts={[
        {
          title: 'legal.terms.essential',
          lines: [
            'legal.terms.essential.rights',
            'legal.terms.essential.share',
            'legal.terms.essential.respect',
          ],
        },
        { title: 'legal.terms.projects', lines: ['legal.terms.projects.text'] },
        { title: 'legal.terms.answers', lines: ['legal.terms.answers.text'] },
        { title: 'legal.todo', lines: ['legal.terms.todo'] },
      ]}
    />
  );
}
