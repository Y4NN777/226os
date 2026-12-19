import {
  CommandPalette,
  CommandPaletteFooter,
  CommandPaletteInput,
} from '@astryxdesign/core/CommandPalette';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useMemo, useRef } from 'react';
import { useSession } from '../../app/session';
import { useI18n } from '../../i18n/I18nProvider';
import { createQuickSource, fullSearch } from './quickSource';
import { normalizeQuery, searchQuery } from './searchQuery';

/** The Ctrl K dialog: pages and actions at once, then the results of the site search. */
export default function QuickPalette({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const session = useSession();
  const username = session.data?.authenticated ? (session.data.user?.username ?? null) : null;
  const typed = useRef('');

  const source = useMemo(
    () => createQuickSource({ t, username, load: (q) => queryClient.query(searchQuery(q)) }),
    [queryClient, t, username],
  );

  const open = (address: string) => {
    onClose();
    void navigate({ href: address });
  };

  return (
    <CommandPalette
      isOpen
      className="quick-palette"
      label={t('shell.search')}
      searchSource={source}
      value=""
      onValueChange={open}
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
      input={
        <CommandPaletteInput
          label={t('shell.search')}
          placeholder={t('quick.placeholder')}
          onChange={(event) => {
            typed.current = event.target.value;
          }}
          onKeyDown={(event) => {
            // Enter with nothing highlighted opens the full results, like a plain search field.
            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
            if (event.currentTarget.getAttribute('aria-activedescendant')) return;
            open(fullSearch(normalizeQuery(typed.current)));
          }}
        />
      }
      footer={<CommandPaletteFooter />}
      renderItem={(item) => {
        const Glyph = item.auxiliaryData?.icon;
        return (
          <span className="quick-item">
            {Glyph ? <Glyph /> : null}
            <span>{item.label}</span>
          </span>
        );
      }}
    />
  );
}
