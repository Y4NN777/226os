import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@astryxdesign/core/Button';
import { Heading } from '@astryxdesign/core/Heading';
import { Icon } from '@astryxdesign/core/Icon';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Text } from '@astryxdesign/core/Text';
import { TextArea } from '@astryxdesign/core/TextArea';
import { useMutation } from '@tanstack/react-query';
import { useRouterState } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../../api/http';
import type { components } from '../../api/schema';
import { useSession } from '../../app/session';
import { Djeli } from '../../components/Djeli';
import { ErrorState } from '../../components/ErrorState';
import { ArrowUpIcon, EditIcon, FileTextIcon, XIcon } from '../../components/icons';
import { useI18n } from '../../i18n/I18nProvider';
import { Weave } from '../landing/weave';
import { signInHref } from '../solve/signIn';
import { Answer, Refusal } from './Answer';
import { useAssistant } from './AssistantProvider';
import { useUnavailable } from './useUnavailable';

type AssistantAnswer = components['schemas']['AssistantAnswer'];

/* Limits mirrored from api/openapi.yaml (AssistantQuestion.question 3 to 1000), counted in code points. */
const MAX_QUESTION = 1000;
/** `question` has minLength 3 in api/openapi.yaml: a shorter one would only earn a 422. */
const MIN_QUESTION = 3;
/* Longest page title appended to a question as context. */
const MAX_PAGE = 200;

const runes = (text: string) => Array.from(text);
const cut = (text: string, max: number) => runes(text).slice(0, max).join('');

/** Starting points from different trades; none is tied to a country or a product. */
const EXAMPLES = [
  'assistant.example.data',
  'assistant.example.blockchain',
  'assistant.example.agents',
] as const;

/** One exchange: the question, then either its answer or the error. Held in memory only; a reload clears it. */
interface Turn {
  id: number;
  question: string;
  answer?: AssistantAnswer;
  error?: unknown;
}

function TurnView({ turn }: { turn: Turn }) {
  const { t } = useI18n();
  const { answer, error, question } = turn;
  const unavailable = error instanceof ApiError && error.status === 503;
  return (
    <li className="assistant-turn">
      <p className="assistant-question">{question}</p>
      {!answer && !error ? (
        <div className="assistant-face">
          <Djeli state="thinking" />
          <Text as="p" type="supporting">
            {t('assistant.loading')}
          </Text>
        </div>
      ) : null}
      {unavailable ? <Text as="p">{t('assistant.unavailable')}</Text> : null}
      {error && !unavailable ? <ErrorState error={error} /> : null}
      {answer?.outcome === 'answered' ? <Answer answer={answer} /> : null}
      {answer?.outcome === 'no_source' ? <Refusal answer={answer} q={question} /> : null}
    </li>
  );
}

/**
 * The assistant beside the page (S9). Members only. Each message is one POST /assistant/answers,
 * answered on its own: the API keeps no conversation, and neither does this panel after a reload.
 * Nothing is sent by itself: every message waits for the member, under the notice that says where
 * it goes. What leaves the browser is the message text, the UI language and, unless the member
 * removes it, the title of the public page being read, appended to the message.
 */
export default function AssistantDock() {
  const { t, locale } = useI18n();
  const { close, pending, page } = useAssistant();
  const session = useSession();
  const address = useRouterState({ select: (state) => state.location.href });
  const { until, mark } = useUnavailable();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState('');
  const [droppedPage, setDroppedPage] = useState<string | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLOListElement>(null);
  const dock = useRef<HTMLElement>(null);
  const signedIn = session.data?.authenticated === true;
  const usedPage = page !== null && page !== droppedPage ? page : null;

  const ask = useMutation({
    mutationFn: (body: components['schemas']['AssistantQuestion']) =>
      api.call(() => api.client.POST('/assistant/answers', { body })),
    retry: false,
  });

  const send = (raw: string) => {
    const question = raw.trim();
    if (runes(question).length < MIN_QUESTION || ask.isPending) return;
    const context = usedPage
      ? `\n\n${t('assistant.page.sent', { page: cut(usedPage, MAX_PAGE) })}`
      : '';
    const id = (turns.at(-1)?.id ?? 0) + 1;
    const settle = (result: Partial<Turn>) => {
      setTurns((list) => list.map((turn) => (turn.id === id ? { ...turn, ...result } : turn)));
    };
    setText('');
    setTurns((list) => [...list, { id, question }]);
    ask.mutate(
      {
        question: cut(question, MAX_QUESTION - runes(context).length) + context,
        lang: locale,
      },
      {
        onSuccess: (answer) => {
          settle({ answer });
        },
        onError: (error) => {
          if (error instanceof ApiError && error.status === 503) mark(error.retryAfter);
          settle({ error });
        },
      },
    );
  };

  // A question asked from the page replaces the message being written; the member sends it.
  const [received, setReceived] = useState(0);
  if (pending && pending.n !== received) {
    setReceived(pending.n);
    if (pending.question) setText(pending.question);
  }
  useEffect(() => {
    field.current?.focus();
  }, [received, signedIn]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (dock.current?.contains(document.activeElement)) close();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [close]);

  // On a phone the panel covers the page: following a link must show where it leads.
  const openedOn = useRef(address);
  useEffect(() => {
    if (openedOn.current === address) return;
    openedOn.current = address;
    if (window.matchMedia('(max-width: 767px)').matches) close();
  }, [address, close]);

  const last = turns.at(-1)?.id;
  useEffect(() => {
    if (last !== undefined) log.current?.lastElementChild?.scrollIntoView({ block: 'start' });
  }, [last]);

  const length = runes(text.trim()).length;
  const [openedAt] = useState(() => Date.now());
  const closed = until > openedAt && turns.length === 0;

  return (
    <aside ref={dock} className="assistant" aria-label={t('assistant.label')}>
      <header className="assistant-head">
        <Weave name="Djéli" className="assistant-weave" width={260} height={90} />
        <Djeli />
        <Heading level={2}>{t('assistant.title')}</Heading>
        <Badge variant="neutral" label={t('assistant.ai')} />
        <span className="assistant-tools">
          {turns.length > 0 ? (
            <IconButton
              variant="ghost"
              label={t('assistant.new')}
              icon={<Icon icon={EditIcon} />}
              isDisabled={ask.isPending}
              onClick={() => {
                setTurns([]);
                field.current?.focus();
              }}
            />
          ) : null}
          <IconButton
            variant="ghost"
            label={t('assistant.close')}
            icon={<Icon icon={XIcon} />}
            onClick={close}
          />
        </span>
      </header>
      {!signedIn ? (
        <div className="assistant-log">
          {session.isPending ? null : (
            <div className="assistant-hello">
              <Djeli />
              <p>{t('assistant.signIn')}</p>
              <Button
                variant="primary"
                label={t('assistant.signIn.action')}
                href={signInHref(address)}
              />
            </div>
          )}
        </div>
      ) : closed ? (
        <div className="assistant-log">
          <p>{t('assistant.unavailable')}</p>
        </div>
      ) : (
        <>
          <div
            className="assistant-log"
            role="log"
            aria-label={t('assistant.log')}
            // Without a visible scrollbar, the keyboard still needs a way in to scroll.
            // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
            tabIndex={0}
          >
            {turns.length === 0 ? (
              <div className="assistant-hello">
                <Djeli />
                <Heading level={3}>{t('assistant.hello')}</Heading>
                <ul aria-label={t('assistant.examples')}>
                  {EXAMPLES.map((key) => (
                    <li key={key}>
                      <button
                        type="button"
                        onClick={() => {
                          send(t(key));
                          field.current?.focus();
                        }}
                      >
                        {t(key)}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <ol ref={log} className="assistant-turns">
                {turns.map((turn) => (
                  <TurnView key={turn.id} turn={turn} />
                ))}
              </ol>
            )}
          </div>
          <form
            className="assistant-form"
            onSubmit={(event) => {
              event.preventDefault();
              send(text);
            }}
          >
            {usedPage ? (
              <p className="assistant-page">
                <FileTextIcon />
                <span>{t('assistant.page', { page: usedPage })}</span>
                <IconButton
                  size="sm"
                  variant="ghost"
                  label={t('assistant.page.remove')}
                  icon={<Icon icon={XIcon} size="sm" />}
                  onClick={() => {
                    setDroppedPage(usedPage);
                  }}
                />
              </p>
            ) : null}
            <div className="assistant-composer">
              <TextArea
                ref={field}
                label={t('assistant.field')}
                isLabelHidden
                placeholder={t('assistant.placeholder')}
                rows={2}
                width="100%"
                value={text}
                onChange={setText}
                onKeyDown={(event) => {
                  // Enter sends; Shift+Enter, or an input method composing, stays in the text.
                  if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) {
                    return;
                  }
                  event.preventDefault();
                  send(text);
                }}
              />
              <IconButton
                type="submit"
                variant="primary"
                label={t('assistant.send')}
                icon={<Icon icon={ArrowUpIcon} />}
                isDisabled={length < MIN_QUESTION}
                isLoading={ask.isPending}
              />
            </div>
            {length > 0 && length < MIN_QUESTION ? (
              <Text as="p" type="supporting">
                {t('assistant.tooShort')}
              </Text>
            ) : null}
            <Text as="p" type="supporting">
              {t('assistant.notice')}
            </Text>
          </form>
        </>
      )}
    </aside>
  );
}
