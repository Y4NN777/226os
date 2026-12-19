import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

/** What the assistant panel shares with the pages that can open it or describe themselves to it. */
interface AssistantValue {
  isOpen: boolean;
  /** Opens the panel; `question` fills the message, which the member then sends. */
  open: (question?: string) => void;
  close: () => void;
  /** A question waiting for the panel, with a counter so the same one can be asked twice. */
  pending: { question: string; n: number } | null;
  /** Title of the public page being read, given with the question unless the member removes it. */
  page: string | null;
  setPage: (title: string | null) => void;
}

const AssistantContext = createContext<AssistantValue | null>(null);

/**
 * Holds the open state of the panel and the question waiting for it. Opening only fills the message field; nothing
 * is sent until the member sends it. Closing returns focus to the element that opened the panel, or to the round button
 * when that element is gone.
 */
export function AssistantProvider({ children }: { children: ReactNode }) {
  const [isOpen, setOpen] = useState(false);
  const [pending, setPending] = useState<AssistantValue['pending']>(null);
  const [page, setPage] = useState<string | null>(null);
  const opener = useRef<Element | null>(null);

  const open = useCallback((question?: string) => {
    opener.current = document.activeElement === document.body ? null : document.activeElement;
    setPending((previous) => ({ question: question?.trim() ?? '', n: (previous?.n ?? 0) + 1 }));
    setOpen(true);
  }, []);
  const close = useCallback(() => {
    setOpen(false);
  }, []);

  // After the panel has left the page, not in `close`: the round button is only back by then.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (isOpen) {
      wasOpen.current = true;
      return;
    }
    if (!wasOpen.current) return;
    wasOpen.current = false;
    // The focus was already taken elsewhere, not lost with the panel.
    if (document.activeElement && document.activeElement !== document.body) return;
    const target = opener.current;
    if (target instanceof HTMLElement && target.isConnected) target.focus();
    if (document.activeElement === document.body) {
      document.querySelector<HTMLElement>('.djeli-button')?.focus();
    }
  }, [isOpen]);

  const value = useMemo(
    () => ({ isOpen, open, close, pending, page, setPage }),
    [isOpen, open, close, pending, page],
  );
  return <AssistantContext value={value}>{children}</AssistantContext>;
}

/** Reads the assistant state. @throws Error when used outside `AssistantProvider`. */
export function useAssistant(): AssistantValue {
  const value = useContext(AssistantContext);
  if (!value) throw new Error('useAssistant must be used inside <AssistantProvider>');
  return value;
}

/** Declares the public page being read, for as long as it is on screen. */
export function useAssistantPage(title: string | undefined) {
  const { setPage } = useAssistant();
  useEffect(() => {
    setPage(title ?? null);
    return () => {
      setPage(null);
    };
  }, [setPage, title]);
}
