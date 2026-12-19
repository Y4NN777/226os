import { Button } from '@astryxdesign/core/Button';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useI18n } from '../../i18n/I18nProvider';

/** Rows of a settings card, one under the other, a hairline between them. */
export function SettingRows({ children }: { children: ReactNode }) {
  return <ul className="settings-rows">{children}</ul>;
}

/**
 * One setting: its name, what it holds, and what can be done. With `children`, the button opens the form under the row
 * and closing gives it the focus back. With `control` or `href`, the row acts by itself; with neither it only informs.
 */
export function SettingRow({
  label,
  value,
  action,
  href,
  control,
  note,
  children,
}: {
  label: string;
  value?: ReactNode;
  /** The word on the button, or on the link. */
  action?: string;
  href?: string;
  control?: ReactNode;
  /** What came of the action, under the row. */
  note?: ReactNode;
  children?: (close: () => void) => ReactNode;
}) {
  const { t } = useI18n();
  const [isOpen, setOpen] = useState(false);
  const panel = useId();
  const button = useRef<HTMLButtonElement>(null);
  const [timesClosed, setTimesClosed] = useState(0);
  useEffect(() => {
    if (timesClosed > 0) button.current?.focus();
  }, [timesClosed]);
  const close = () => {
    setOpen(false);
    setTimesClosed((times) => times + 1);
  };
  return (
    <li className="settings-row">
      <div className="settings-row-line">
        <div className="settings-row-text">
          <span>{label}</span>
          {value ? <small>{value}</small> : null}
        </div>
        {control}
        {action && href ? (
          <Button
            variant="secondary"
            label={t('settings.row.named', { action, label })}
            href={href}
          >
            {action}
          </Button>
        ) : null}
        {action && children ? (
          <Button
            ref={button}
            variant="secondary"
            label={t('settings.row.named', { action, label })}
            aria-expanded={isOpen}
            aria-controls={panel}
            onClick={() => {
              setOpen(!isOpen);
            }}
          >
            {action}
          </Button>
        ) : null}
      </div>
      {note}
      {children ? (
        <div id={panel} hidden={!isOpen} className="settings-row-panel">
          {isOpen ? children(close) : null}
        </div>
      ) : null}
    </li>
  );
}
