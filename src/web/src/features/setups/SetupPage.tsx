import { AlertDialog } from '@astryxdesign/core/AlertDialog';
import { Button } from '@astryxdesign/core/Button';
import { Heading } from '@astryxdesign/core/Heading';
import { useNavigate, useParams } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../../api/http';
import { useSession } from '../../app/session';
import { Avatar } from '../../components/Avatar';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { LoadingState } from '../../components/LoadingState';
import { PersonLabel } from '../../components/PersonLabel';
import { Section } from '../../components/Section';
import { Trail } from '../../components/Trail';
import { usePerson } from '../../components/usePerson';
import { useI18n } from '../../i18n/I18nProvider';
import { useAssistantPage } from '../assistant/AssistantProvider';
import { CodeSample } from '../assistant/CodeSample';
import { formatDate } from '../discover/present';
import { FailureNotice, FocusRegion } from '../identity/notices';
import { Outside } from '../industry/Outside';
import { ReportButton } from '../moderation/ReportButton';
import { useRemoveSetup, useSetup } from './api';
import { cleanGithubUrl, repositoryOf } from './github';
import { PieceCounts } from './PieceCounts';
import { EditSetupForm } from './SetupForm';
import './setups.css';
import { TakeSetup } from './TakeSetup';
import type { Setup, SetupFile } from './types';

/** How many files are drawn at first: a setup can have 300. */
const FILES_SHOWN = 12;
/** Beyond this many characters a file is shown without colours, which cost more than they help. */
const COLORED_LENGTH = 20_000;

const languages: Record<string, string> = {
  md: 'markdown',
  mdc: 'markdown',
  json: 'json',
  jsonc: 'json',
  yaml: 'yaml',
  yml: 'yaml',
  sh: 'bash',
  py: 'python',
  js: 'javascript',
  mjs: 'javascript',
  ts: 'typescript',
  go: 'go',
  rs: 'rust',
};

function languageOf({ path, content }: SetupFile): string {
  const extension = path.split('.').at(-1)?.toLowerCase() ?? '';
  return (content.length <= COLORED_LENGTH && languages[extension]) || 'plaintext';
}

/** The files as inert text, each with its path and a copy button. */
function Files({ files }: { files: readonly SetupFile[] }) {
  const { t } = useI18n();
  const [shown, setShown] = useState(FILES_SHOWN);
  const rest = files.length - shown;
  return (
    <Section title={t('setups.files')} isPanel>
      <p className="setups-note">{t('setups.files.read')}</p>
      <div className="setups-files">
        {files.slice(0, shown).map((file) => (
          <CodeSample
            key={file.path}
            title={file.path}
            code={file.content}
            language={languageOf(file)}
            maxHeight={420}
          />
        ))}
      </div>
      {rest > 0 ? (
        <div>
          <Button
            label={t('setups.files.more', { n: Math.min(rest, FILES_SHOWN) })}
            onClick={() => {
              setShown(shown + FILES_SHOWN);
            }}
          />
        </div>
      ) : null}
    </Section>
  );
}

/** Takes the author's own setup off the site, after a confirmation. */
function RemoveButton({ id, username }: { id: string; username: string }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const remove = useRemoveSetup(id);
  const [isOpen, setOpen] = useState(false);
  return (
    <div>
      {remove.isError ? <FailureNotice error={remove.error} /> : null}
      <Button
        variant="ghost"
        label={t('setups.remove')}
        onClick={() => {
          setOpen(true);
        }}
      />
      <AlertDialog
        isOpen={isOpen}
        onOpenChange={setOpen}
        title={t('setups.remove.title')}
        description={t('setups.remove.body')}
        cancelLabel={t('setups.cancel')}
        actionLabel={t('setups.remove')}
        isActionLoading={remove.isPending}
        onAction={() => {
          remove.mutate(undefined, {
            onSuccess: () => void navigate({ to: '/profils/$username', params: { username } }),
            onError: () => {
              setOpen(false);
            },
          });
        }}
      />
    </div>
  );
}

/** What its author does with the page: `isBack` is true once the form has been left. */
interface Editing {
  onEdit: () => void;
  isBack: boolean;
}

function Facts({ setup, onEdit, isBack }: { setup: Setup } & Editing) {
  const { t, locale } = useI18n();
  const user = useSession().data?.user;
  const edit = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (isBack) edit.current?.focus();
  }, [isBack]);
  const isOwn = user !== null && user !== undefined && user.username === setup.author.username;
  return (
    <Section title={t('setups.facts')} isPanel>
      <dl className="ui-facts">
        <dt>{t('setups.facts.tools')}</dt>
        <dd>{setup.tools.join(', ')}</dd>
        <dt>{t('setups.facts.professions')}</dt>
        <dd>{setup.professions.map((id) => t(`feed.trade.${id}`)).join(', ')}</dd>
        <dt>{t('setups.facts.date')}</dt>
        <dd>
          <time dateTime={setup.created_at}>{formatDate(setup.created_at, locale)}</time>
        </dd>
      </dl>
      {isOwn ? (
        <div className="setups-buttons">
          <Button ref={edit} label={t('setups.edit')} onClick={onEdit} />
          <RemoveButton id={setup.id} username={user.username} />
        </div>
      ) : null}
      {user && !isOwn ? (
        <ReportButton
          target={{ type: 'setup', id: setup.id }}
          label={t('moderation.report')}
          isTextShown
        />
      ) : null}
    </Section>
  );
}

function Detail({ setup, ...editing }: { setup: Setup } & Editing) {
  const { t } = useI18n();
  const { name, href } = usePerson(setup.author);
  const repository = setup.github_url ? repositoryOf(setup.github_url) : null;
  return (
    <div className="ui-page setups-page">
      <Trail
        steps={[
          { label: t('connect.title'), href: '/connect' },
          ...(href ? [{ label: name, href }] : []),
        ]}
      />
      <div className="setups-head">
        <Heading level={1}>{setup.title}</Heading>
        <p className="setups-summary">{setup.summary}</p>
        <div className="ui-meta">
          <span className="setups-author">
            <Avatar name={name} size="sm" />
            <PersonLabel person={setup.author} />
          </span>
          <PieceCounts pieces={setup.pieces} />
        </div>
      </div>
      <div className="ui-columns">
        <div className="ui-columns-main">
          {setup.steps.length > 0 ? (
            <Section title={t('setups.steps')} isPanel>
              <ol className="setups-steps">
                {setup.steps.map((step, index) => (
                  <li key={index}>
                    <b aria-hidden="true">{index + 1}</b>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
            </Section>
          ) : null}
          {setup.github_url && repository ? (
            <Section title={t('setups.source')} isPanel>
              <p>
                <Outside href={cleanGithubUrl(setup.github_url)} isMemberContent>
                  {cleanGithubUrl(setup.github_url).replace('https://github.com/', '')}
                </Outside>
              </p>
            </Section>
          ) : null}
          {setup.files.length > 0 ? <Files files={setup.files} /> : null}
          {setup.lesson ? (
            <Section title={t('setups.lesson')} isPanel>
              <p>{setup.lesson}</p>
            </Section>
          ) : null}
        </div>
        <div className="ui-columns-aside">
          <TakeSetup setup={setup} />
          <Facts setup={setup} {...editing} />
        </div>
      </div>
    </div>
  );
}

/** The form of the author, in place of the page. */
function Edit({ setup, onDone }: { setup: Setup; onDone: () => void }) {
  const { t } = useI18n();
  return (
    <div className="ui-page setups-page">
      <Trail
        steps={[
          { label: t('connect.title'), href: '/connect' },
          { label: t('setups.write.profile'), href: `/profils/${setup.author.username}` },
        ]}
      />
      <FocusRegion>
        <div className="setups-head">
          <Heading level={1}>{t('setups.edit.title')}</Heading>
        </div>
      </FocusRegion>
      <EditSetupForm setup={setup} onDone={onDone} />
    </div>
  );
}

/**
 * One setup: steps, source, files as inert text, what broke. Public to read; a 404 says it is no longer there. Its author
 * edits it in place.
 */
export function SetupPage() {
  const { t } = useI18n();
  const { setupId } = useParams({ from: '/app/connect/facons/$setupId' });
  const setup = useSetup(setupId);
  const [editing, setEditing] = useState<'never' | 'now' | 'done'>('never');
  useAssistantPage(setup.data?.title);
  if (setup.isPending) return <LoadingState />;
  if (setup.isError) {
    return setup.error instanceof ApiError && setup.error.status === 404 ? (
      <EmptyState
        headingLevel={1}
        title={t('setups.notFound')}
        actions={<Button label={t('setups.back')} href="/connect" />}
      />
    ) : (
      <ErrorState error={setup.error} onRetry={() => void setup.refetch()} />
    );
  }
  return editing === 'now' ? (
    <Edit
      setup={setup.data}
      onDone={() => {
        setEditing('done');
      }}
    />
  ) : (
    <Detail
      setup={setup.data}
      isBack={editing === 'done'}
      onEdit={() => {
        setEditing('now');
      }}
    />
  );
}
