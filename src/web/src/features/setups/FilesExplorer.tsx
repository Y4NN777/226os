import { Button } from '@astryxdesign/core/Button';
import { Heading } from '@astryxdesign/core/Heading';
import { Icon } from '@astryxdesign/core/Icon';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { DownloadIcon } from '../../components/icons';
import { useI18n } from '../../i18n/I18nProvider';
import { saveAll } from './download';
import './explorer.css';
import { FileReader } from './FileReader';
import { useFileSize } from './fileSize';
import { FileTree } from './FileTree';
import { groupFiles, groupOf } from './tree';
import type { FileKind, Setup } from './types';

const ROUTE = '/app/connect/facons/$setupId';
/** Where the tree goes above the reader, as in explorer.css. */
const STACKED = '(max-width: 767px)';

/**
 * The files of a setup: a tree by kind and one open file, whose path is in the address. Without one the first file is
 * open. What is drawn is text, never run, and nothing leaves the browser.
 */
export function FilesExplorer({ setup }: { setup: Setup }) {
  const { t } = useI18n();
  const size = useFileSize();
  const titleId = useId();
  const { files } = setup;
  const groups = useMemo(() => groupFiles(files), [files]);
  const total = useMemo(() => size(...files.map(({ content }) => content)), [files, size]);

  const { file: asked } = useSearch({ from: ROUTE });
  const navigate = useNavigate({ from: '/connect/facons/$setupId' });
  const path = asked ?? groups[0]?.entries[0]?.file.path ?? '';
  const current = files.find((file) => file.path === path);

  // The group of a file opens when the file does, from a link or the back button too; it can then be folded.
  const [seen, setSeen] = useState<string>();
  const [open, setOpen] = useState<ReadonlySet<FileKind>>(new Set());
  if (seen !== path) {
    setSeen(path);
    const kind = groupOf(groups, path);
    if (kind && !open.has(kind)) setOpen(new Set([...open, kind]));
  }

  const [isRaw, setRaw] = useState(false);
  const [left, setLeft] = useState<number>();
  const tree = useRef<HTMLElement>(null);
  const reader = useRef<HTMLDivElement>(null);
  /** What the next change of file must do, once drawn: show the reader, or give the focus back to the tree. */
  const next = useRef<{ show?: true; closed?: string }>({});

  const show = useCallback(() => {
    if (!window.matchMedia(STACKED).matches) return;
    const isStill = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    reader.current?.scrollIntoView({ block: 'start', behavior: isStill ? 'auto' : 'smooth' });
  }, []);
  useEffect(() => {
    const { show: isShown, closed } = next.current;
    next.current = {};
    if (isShown) show();
    if (closed === undefined) return;
    const rows = [...(tree.current?.querySelectorAll<HTMLElement>('[data-path]') ?? [])];
    // An attached file leaves the tree with the reader: its skill is the closest line.
    const row =
      rows.find(({ dataset }) => dataset.path === closed) ??
      rows.find(({ dataset }) => dataset.holds?.split('\n').includes(closed));
    (row ?? tree.current?.querySelector('button'))?.focus();
  }, [path, show]);

  const go = (file: string) => void navigate({ search: { file }, resetScroll: false });
  const choose = useCallback(
    (file: string) => {
      if (file === path) {
        show();
        return;
      }
      next.current = { show: true };
      void navigate({ search: { file }, resetScroll: false });
    },
    [navigate, path, show],
  );
  const toggle = useCallback((kind: FileKind) => {
    setOpen((before) => {
      const after = new Set(before);
      if (!after.delete(kind)) after.add(kind);
      return after;
    });
  }, []);

  return (
    <section className="fx" aria-labelledby={titleId}>
      <div className="fx-head">
        <div className="fx-title">
          <Heading level={2} id={titleId}>
            {t('setups.files')}
          </Heading>
          <p className="fx-quiet">
            {t(`setups.files.${files.length > 1 ? 'many' : 'one'}`, {
              n: files.length,
              size: total,
            })}
          </p>
        </div>
        <span className="fx-quiet" role="status">
          {left === undefined
            ? ''
            : t(left > 0 ? 'setups.files.zip.left' : 'setups.files.zip.done', { n: left })}
        </span>
        <Button
          variant="ghost"
          label={t(open.size > 0 ? 'setups.files.fold' : 'setups.files.unfold')}
          onClick={() => {
            setOpen(new Set(open.size > 0 ? [] : groups.map(({ kind }) => kind)));
          }}
        />
        <Button
          label={t('setups.files.zip')}
          icon={<Icon icon={DownloadIcon} />}
          onClick={() => {
            setLeft(saveAll(setup.title, files));
          }}
        />
      </div>
      <div className="fx-columns">
        <FileTree
          ref={tree}
          groups={groups}
          open={open}
          path={path}
          onToggle={toggle}
          onChoose={choose}
        />
        {current ? (
          <FileReader
            key={current.path}
            ref={reader}
            file={current}
            isRaw={isRaw}
            onRaw={setRaw}
            onClose={() => {
              next.current = { closed: current.path };
              go('');
            }}
          />
        ) : (
          <div className="fx-reader fx-empty" ref={reader}>
            <p className="fx-quiet" role="status">
              {t(path ? 'setups.files.gone' : 'setups.files.none')}
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
