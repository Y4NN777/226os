import { Button } from '@astryxdesign/core/Button';
import { Link } from '@astryxdesign/core/Link';
import { useQueryClient } from '@tanstack/react-query';
import { Component, type ReactNode } from 'react';
import { EmptyState } from '../components/EmptyState';
import { isMissingPart } from '../components/chunkError';
import { AlertCircleIcon } from '../components/icons';
import { useI18n } from '../i18n/I18nProvider';
import { currentPage } from './reload';
import { forgetPrivateData } from './session';

interface CrashProps {
  error: unknown;
  /** Draws the page again. */
  reset: () => void;
}

/** What happened in plain words, a retry, a way home. The error itself is never written. */
function Crash({ error, onRetry, home }: { error: unknown; onRetry: () => void; home: ReactNode }) {
  const { t } = useI18n();
  const isUpdate = isMissingPart(error);
  return (
    <div role="alert">
      <EmptyState
        headingLevel={1}
        icon={AlertCircleIcon}
        title={t(isUpdate ? 'crash.update.title' : 'crash.title')}
        description={t(isUpdate ? 'crash.update' : 'crash.body')}
        actions={
          <>
            {isUpdate ? (
              <Button
                label={t('crash.reload')}
                variant="primary"
                onClick={() => {
                  currentPage.reload();
                }}
              />
            ) : (
              <Button label={t('state.retry')} variant="primary" onClick={onRetry} />
            )}
            {home}
          </>
        }
      />
    </div>
  );
}

/** A page that crashed, in its place inside the frame, which still works. */
export function PageError({ error, reset }: CrashProps) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  return (
    <Crash
      error={error}
      onRetry={() => {
        // The answer that could not be drawn is asked again, not only drawn again.
        forgetPrivateData(queryClient);
        reset();
      }}
      home={<Link href="/">{t('notFound.back')}</Link>}
    />
  );
}

/**
 * The frame itself crashed: this page stands alone. Its way home is a plain link, which loads the
 * site from the start.
 */
export function FrameError({ error, reset }: CrashProps) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  return (
    <main className="auth-layout">
      <div className="not-found">
        <Crash
          error={error}
          onRetry={() => {
            queryClient.clear();
            reset();
          }}
          home={
            <a href="/" className="app-nav-link">
              {t('notFound.back')}
            </a>
          }
        />
      </div>
    </main>
  );
}

/** The last net, outside the router. */
export class AppBoundary extends Component<
  { children: ReactNode },
  { caught: { error: unknown } | null }
> {
  override state: { caught: { error: unknown } | null } = { caught: null };

  static getDerivedStateFromError(error: unknown) {
    return { caught: { error } };
  }

  override render() {
    const { caught } = this.state;
    if (!caught) return this.props.children;
    return (
      <FrameError
        error={caught.error}
        reset={() => {
          this.setState({ caught: null });
        }}
      />
    );
  }
}
