import { Link } from '@astryxdesign/core/Link';
import { VisuallyHidden } from '@astryxdesign/core/VisuallyHidden';
import { useQuery } from '@tanstack/react-query';
import { useLocation, useNavigate } from '@tanstack/react-router';
import { useEffect, useId, useRef, useState, type KeyboardEvent as FieldKeyEvent } from 'react';
import { Djeli } from '../../components/Djeli';
import { SearchIcon, type SvgIcon } from '../../components/icons';
import { useI18n } from '../../i18n/I18nProvider';
import { useAssistant } from '../assistant/AssistantProvider';
import { useUnavailable } from '../assistant/useUnavailable';
import { requestFieldFocus } from './fieldFocus';
import { pageGroups } from './hits';
import { isSearchable, normalizeQuery, searchQuery } from './searchQuery';
import { usePaused } from './usePaused';
import './search.css';

const RESULTS_PAGE = '/recherche';
const PAUSE_MS = 250;
/** Results shown for each kind; the page has the others. */
const PER_GROUP = 3;

const isMac = /Mac|iPhone|iPad/.test(navigator.userAgent);

/** "/" types a slash in a field, and goes to the search anywhere else. */
function isTyping(target: EventTarget | null) {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || target.matches('input, textarea, select'))
  );
}

/** Ctrl K, Cmd K, or "/" outside a field; an open dialog keeps the keyboard. */
function useShortcut(run: () => void) {
  const latest = useRef(run);
  useEffect(() => {
    latest.current = run;
  });
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.altKey || event.shiftKey || event.defaultPrevented) return;
      const isCombination = event.ctrlKey || event.metaKey;
      const isShortcut = isCombination && event.key.toLowerCase() === 'k';
      const isSlash = !isCombination && event.key === '/' && !isTyping(event.target);
      if ((!isShortcut && !isSlash) || document.querySelector('dialog[open]')) return;
      event.preventDefault();
      latest.current();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);
}

/** A line of the panel. */
interface Choice {
  key: string;
  label: string;
  icon: SvgIcon | null;
  run: () => void;
}

/** The lines of the panel under their heading; a section without one is a line alone. */
interface ChoiceSection {
  key: string;
  heading?: string;
  choices: Choice[];
}

/**
 * The site search in the top bar. One types in the field itself; from two characters a panel opens under it and the
 * page stays visible. It follows the WAI-ARIA combobox pattern: the cursor never leaves the field, and
 * `aria-activedescendant` names the chosen line. The results page has its own field, so this one leaves the bar there
 * and only keeps the shortcut. On a phone it is a link to that page.
 */
export function SearchField({ isPhone }: { isPhone: boolean }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const assistant = useAssistant();
  const { until } = useUnavailable();
  const [now] = useState(() => Date.now());
  const isResultsPage = useLocation({ select: (location) => location.pathname === RESULTS_PAGE });
  const [text, setText] = useState('');
  const [isOpen, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();

  const q = normalizeQuery(text);
  const paused = usePaused(q, PAUSE_MS);
  // The answer is read under the text of the moment only, so a late one for an older text is never shown.
  const isSettled = paused === q;
  const query = useQuery({
    ...searchQuery(paused),
    enabled: isOpen && isSettled && isSearchable(q),
  });
  const groups = isSettled ? query.data?.groups : undefined;

  const goToResults = () => {
    requestFieldFocus();
    void navigate({ to: RESULTS_PAGE, search: q ? { q } : {} });
  };

  useShortcut(() => {
    if (isResultsPage) document.querySelector<HTMLElement>('.srch-form input')?.focus();
    else if (isPhone) goToResults();
    else input.current?.focus();
  });

  if (isResultsPage) return null;
  if (isPhone) {
    return (
      <Link
        href={RESULTS_PAGE}
        className="search-link"
        aria-label={t('search.field.label')}
        onClick={requestFieldFocus}
      >
        <SearchIcon />
      </Link>
    );
  }

  const found: ChoiceSection[] = pageGroups.flatMap(({ name, label, icon, path }) => {
    const hits = (groups?.[name]?.items ?? []).slice(0, PER_GROUP);
    if (hits.length === 0) return [];
    const choices = hits.map((hit) => ({
      key: hit.id,
      label: hit.title,
      icon,
      run: () => void navigate({ href: path(hit.id) }),
    }));
    return [{ key: name, heading: t(label), choices }];
  });
  const sections: ChoiceSection[] = [
    ...(until > now
      ? []
      : [
          {
            key: 'ask',
            choices: [
              {
                key: 'ask',
                label: t('search.ask', { q }),
                icon: null,
                run: () => {
                  assistant.open(q);
                },
              },
            ],
          },
        ]),
    ...found,
    {
      key: 'all',
      choices: [{ key: 'all', label: t('search.field.all'), icon: SearchIcon, run: goToResults }],
    },
  ];
  const choices = sections.flatMap((section) => section.choices);
  const isPanelOpen = isOpen && isSearchable(q);
  const count = found.reduce((sum, section) => sum + section.choices.length, 0);
  const panelId = `${id}-panel`;
  const optionId = (choice: Choice) => `${id}-${choice.key}`;
  const chosen = isPanelOpen ? choices[active] : undefined;

  const close = () => {
    setOpen(false);
    setActive(-1);
  };
  const choose = (choice: Choice) => {
    close();
    setText('');
    choice.run();
  };
  const move = (step: 1 | -1) => {
    setOpen(true);
    // One more place than the lines: the text itself, between the last and the first.
    const places = choices.length + 1;
    const next = ((active + 1 + step + places) % places) - 1;
    setActive(next);
    const target = choices[next];
    if (target) document.getElementById(optionId(target))?.scrollIntoView({ block: 'nearest' });
  };
  const onKeyDown = (event: FieldKeyEvent<HTMLInputElement>) => {
    // While an input method composes a word, its keys are not ours.
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!isSearchable(q)) return;
      event.preventDefault();
      move(event.key === 'ArrowDown' ? 1 : -1);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      if (isPanelOpen) close();
      else setText('');
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (chosen) choose(chosen);
      else {
        close();
        setText('');
        goToResults();
      }
    }
  };

  return (
    <div
      className="search-field"
      role="search"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) close();
      }}
    >
      <SearchIcon />
      <input
        ref={input}
        type="text"
        role="combobox"
        aria-label={t('search.field.label')}
        aria-autocomplete="list"
        aria-expanded={isPanelOpen}
        aria-controls={isPanelOpen ? panelId : undefined}
        aria-activedescendant={chosen ? optionId(chosen) : undefined}
        aria-keyshortcuts="Control+K Meta+K"
        placeholder={t('search.field.label')}
        enterKeyHint="search"
        autoComplete="off"
        spellCheck={false}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          setOpen(true);
          setActive(-1);
        }}
        onKeyDown={onKeyDown}
      />
      <kbd aria-hidden="true">{isMac ? '⌘ K' : 'Ctrl K'}</kbd>
      {isPanelOpen ? (
        <div
          id={panelId}
          className="search-panel"
          role="listbox"
          tabIndex={-1}
          aria-label={t('search.field.label')}
          // The field keeps the cursor while one clicks in the panel.
          onMouseDown={(event) => {
            event.preventDefault();
          }}
        >
          {sections.map((section) => {
            const lines = section.choices.map((choice) => {
              const Glyph = choice.icon;
              return (
                <button
                  type="button"
                  tabIndex={-1}
                  key={choice.key}
                  id={optionId(choice)}
                  role="option"
                  aria-selected={choice === chosen}
                  onClick={() => {
                    choose(choice);
                  }}
                >
                  {Glyph ? <Glyph /> : <Djeli size="mini" />}
                  <span>{choice.label}</span>
                </button>
              );
            });
            return section.heading ? (
              <div key={section.key} role="group" aria-label={section.heading}>
                <p aria-hidden="true">{section.heading}</p>
                {lines}
              </div>
            ) : (
              lines
            );
          })}
        </div>
      ) : null}
      {/* Always mounted, so the count is announced when it arrives. */}
      <VisuallyHidden as="p" aria-live="polite">
        {isPanelOpen && groups
          ? t(count === 1 ? 'search.field.count.one' : 'search.field.count.other', { n: count })
          : null}
      </VisuallyHidden>
    </div>
  );
}
