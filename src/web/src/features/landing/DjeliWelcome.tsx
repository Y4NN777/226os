import { useCallback, useEffect, useRef, useState } from 'react';
import { readStorage, writeStorage } from '../../app/storage';
import { Djeli } from '../../components/Djeli';
import { XIcon } from '../../components/icons';
import { RouterAnchor } from '../../components/RouterAnchor';
import { useI18n } from '../../i18n/I18nProvider';
import type { MessageKey } from '../../i18n/messages';
import { AssistantButton, AssistantPanel } from '../assistant/AssistantHost';
import { useAssistant } from '../assistant/AssistantProvider';
import './welcome.css';

/** Set as soon as the welcome has been shown on this device. Holds nothing else. */
const SEEN_KEY = '226os.djeliWelcomed';
/** Time left to read the page first; less for someone who already scrolls. */
const WAIT_MS = 4500;
const WAIT_SCROLLING_MS = 1800;
const SCROLLED_PX = 260;
/** Shortest pause after the choice about cookies: one thing at a time. */
const PAUSE_MS = 900;

/** The visit: sections of the page by id. One without data is not on the page, so not visited. */
const STOPS: readonly { id: string; text: MessageKey }[] = [
  { id: 'projets', text: 'landing.welcome.projects' },
  { id: 'personnes', text: 'landing.welcome.people' },
  { id: 'reponses', text: 'landing.welcome.answers' },
];

const matches = (query: string) => typeof matchMedia === 'function' && matchMedia(query).matches;

/** The bubble and the head. Mounted only while they are shown. */
function Bubble({ onClose, onProblem }: { onClose: () => void; onProblem: () => void }) {
  const { t } = useI18n();
  // 0 is the greeting, then one step per stop, then the goodbye.
  const [step, setStep] = useState(0);
  const [stops, setStops] = useState<typeof STOPS>([]);
  // A live region is announced when its text changes, not when it arrives already full.
  const [isSpoken, setSpoken] = useState(false);
  const root = useRef<HTMLElement>(null);
  const stop = step > 0 ? stops[step - 1] : undefined;
  const isEnd = step > 0 && !stop;

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSpoken(true);
    }, 50);
    return () => {
      window.clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && root.current?.contains(document.activeElement)) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  // Only after the visitor pressed a button here: arriving never takes the focus.
  useEffect(() => {
    if (step === 0) return;
    root.current?.querySelector<HTMLElement>('.djw-actions > *')?.focus({ preventScroll: true });
  }, [step]);

  const goTo = (next: number, list: typeof STOPS) => {
    setStops(list);
    setStep(next);
    const target = list[next - 1];
    if (!target) return;
    document.getElementById(target.id)?.scrollIntoView({
      block: 'start',
      behavior: matches('(prefers-reduced-motion: reduce)') ? 'auto' : 'smooth',
    });
  };

  return (
    <section ref={root} className="djw" aria-label={t('landing.welcome.label')}>
      <div className="djw-bubble">
        <button
          type="button"
          className="djw-close"
          aria-label={t('landing.welcome.close')}
          onClick={onClose}
        >
          <XIcon aria-hidden="true" />
        </button>
        <div role="status">
          {!isSpoken ? null : stop ? (
            <>
              <p className="djw-count">
                {t('landing.welcome.step', { n: step, total: stops.length })}
              </p>
              <p>{t(stop.text)}</p>
            </>
          ) : (
            <>
              <h2>{t(isEnd ? 'landing.welcome.end' : 'landing.welcome.hello')}</h2>
              <p>{t(isEnd ? 'landing.welcome.endText' : 'landing.welcome.helloText')}</p>
            </>
          )}
        </div>
        <div className="djw-actions">
          {stop ? (
            <>
              <button
                type="button"
                className="djw-main"
                onClick={() => {
                  goTo(step + 1, stops);
                }}
              >
                {t(step < stops.length ? 'landing.welcome.next' : 'landing.welcome.finish')}
              </button>
              <button type="button" onClick={onClose}>
                {t('landing.welcome.alone')}
              </button>
            </>
          ) : isEnd ? (
            <>
              <RouterAnchor href="/inscription" className="djw-main">
                {t('landing.nav.signup')}
              </RouterAnchor>
              <RouterAnchor href="/build" className="djw-soft">
                {t('landing.welcome.browse')}
              </RouterAnchor>
            </>
          ) : (
            <>
              <button
                type="button"
                className="djw-main"
                onClick={() => {
                  goTo(
                    1,
                    STOPS.filter(({ id }) => document.getElementById(id)),
                  );
                }}
              >
                {t('landing.welcome.yes')}
              </button>
              <button type="button" className="djw-soft" onClick={onProblem}>
                {t('landing.welcome.problem')}
              </button>
              <RouterAnchor href="/inscription">{t('landing.nav.signup')}</RouterAnchor>
            </>
          )}
        </div>
      </div>
      <Djeli className="djw-head" />
    </section>
  );
}

/**
 * Djéli on the landing: the round button, the assistant panel and, once per device, a welcome that
 * comes out of the corner after a moment. It never takes the focus, and leaves at the first no.
 * On a phone it waits for `consentDecided`: the choice about cookies needs the same place.
 */
export function DjeliWelcome({ consentDecided = true }: { consentDecided?: boolean }) {
  const { isOpen, open } = useAssistant();
  const [isSeen, setSeen] = useState(() => readStorage(SEEN_KEY) === '1');
  const [isShown, setShown] = useState(false);
  const [arrived] = useState(() => Date.now());
  const hadFocus = useRef(false);

  const show = useCallback(() => {
    setShown(true);
    setSeen(true);
    writeStorage(SEEN_KEY, '1');
  }, []);
  const close = useCallback(() => {
    hadFocus.current = true;
    setShown(false);
  }, []);

  useEffect(() => {
    if (isSeen || isOpen) return;
    if (!consentDecided && matches('(max-width: 767px)')) return;
    const elapsed = () => Date.now() - arrived;
    const timer = window.setTimeout(show, Math.max(PAUSE_MS, WAIT_MS - elapsed()));
    const onScroll = () => {
      if (window.scrollY > SCROLLED_PX && elapsed() > WAIT_SCROLLING_MS) show();
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('scroll', onScroll);
    };
  }, [arrived, consentDecided, isOpen, isSeen, show]);

  // Closing removes the pressed button: the focus goes to the round button that comes back.
  useEffect(() => {
    if (isShown || !hadFocus.current) return;
    hadFocus.current = false;
    document.querySelector<HTMLElement>('.djeli-button')?.focus({ preventScroll: true });
  }, [isShown]);

  return (
    <>
      {isShown ? (
        <Bubble
          onClose={close}
          onProblem={() => {
            setShown(false);
            open();
          }}
        />
      ) : (
        <AssistantButton
          onPress={() => {
            if (isSeen) open();
            else show();
          }}
        />
      )}
      <AssistantPanel />
    </>
  );
}
