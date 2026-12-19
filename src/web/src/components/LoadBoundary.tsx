import { Button } from '@astryxdesign/core/Button';
import { Component, type ReactNode } from 'react';
import { currentPage } from '../app/reload';
import { useI18n } from '../i18n/I18nProvider';
import { isMissingPart } from './chunkError';

/** A small card above the page: the rest of the site goes on. Never the technical message. */
function LoadNotice({ error, onClose }: { error: unknown; onClose: () => void }) {
  const { t } = useI18n();
  return (
    <div role="alert" className="load-notice">
      <p>{t(isMissingPart(error) ? 'crash.update' : 'crash.part')}</p>
      <div>
        <Button
          label={t('crash.reload')}
          variant="secondary"
          onClick={() => {
            currentPage.reload();
          }}
        />
        <Button label={t('crash.close')} variant="ghost" onClick={onClose} />
      </div>
    </div>
  );
}

interface Props {
  children: ReactNode;
  /** Takes the part, and this boundary with it, off the page. */
  onClose: () => void;
}

/**
 * Around a part that is loaded when it is first opened (the search, the assistant): if it cannot
 * load or crashes, the page under it stays and the person is told.
 */
export class LoadBoundary extends Component<Props, { caught: { error: unknown } | null }> {
  override state: { caught: { error: unknown } | null } = { caught: null };

  static getDerivedStateFromError(error: unknown) {
    return { caught: { error } };
  }

  override render() {
    const { caught } = this.state;
    if (!caught) return this.props.children;
    return <LoadNotice error={caught.error} onClose={this.props.onClose} />;
  }
}
