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

export function AssistantProvider({ children }: { children: ReactNode }) {
  const [isOpen, setOpen] = useState(false);
  const [pending, setPending] = useState<AssistantValue['pending']>(null);
  const [page, setPage] = useState<string | null>(null);
  const opener = useRef<Element | null>(null);

  const open = useCallback((question?: string) => {
    if (document.activeElement !== document.body) opener.current = document.activeElement;
    setPending((previous) => ({ question: question?.trim() ?? '', n: (previous?.n ?? 0) + 1 }));
    setOpen(true);
  }, []);
  const close = useCallback(() => {
    setOpen(false);
    if (opener.current instanceof HTMLElement && opener.current.isConnected) opener.current.focus();
  }, []);

  const value = useMemo(
    () => ({ isOpen, open, close, pending, page, setPage }),
    [isOpen, open, close, pending, page],
  );
  return <AssistantContext value={value}>{children}</AssistantContext>;
}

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
