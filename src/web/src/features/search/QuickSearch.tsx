import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { LoadBoundary } from '../../components/LoadBoundary';
import { SearchIcon } from '../../components/icons';
import { useI18n } from '../../i18n/I18nProvider';
import './search.css';

// Loaded on first use: most visits never open it.
const QuickPalette = lazy(() => import('./QuickPalette'));

const isMac = /Mac|iPhone|iPad/.test(navigator.userAgent);

/** "/" types a slash in a field, and opens the search anywhere else. */
function isTyping(target: EventTarget | null) {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || target.matches('input, textarea, select'))
  );
}

/** The site search of the top bar: a button that opens the palette, with Ctrl K (⌘K) and "/". */
export function QuickSearch() {
  const { t } = useI18n();
  const [isOpen, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.altKey || event.shiftKey || event.defaultPrevented) return;
      const isShortcut = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k';
      const isSlash =
        event.key === '/' && !event.ctrlKey && !event.metaKey && !isTyping(event.target);
      if (!isShortcut && !isSlash) return;
      // Another dialog is open: it keeps the keyboard.
      if (document.querySelector('dialog[open]')) return;
      event.preventDefault();
      setOpen(true);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="quick-trigger"
        aria-label={t('shell.search')}
        aria-haspopup="dialog"
        aria-keyshortcuts="Control+K Meta+K"
        onClick={() => {
          setOpen(true);
        }}
      >
        <SearchIcon />
        <span className="quick-trigger-text">{t('quick.trigger')}</span>
        <kbd aria-hidden="true">{isMac ? '⌘ K' : 'Ctrl K'}</kbd>
      </button>
      {isOpen ? (
        <LoadBoundary onClose={close}>
          <Suspense fallback={null}>
            <QuickPalette onClose={close} />
          </Suspense>
        </LoadBoundary>
      ) : null}
    </>
  );
}
