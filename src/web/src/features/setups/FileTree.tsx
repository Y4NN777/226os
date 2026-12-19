import { Icon } from '@astryxdesign/core/Icon';
import { memo, type CSSProperties, type Ref } from 'react';
import { useI18n } from '../../i18n/I18nProvider';
import { beadColors } from './beads';
import type { TreeEntry, TreeGroup } from './tree';
import type { FileKind } from './types';

interface RowProps {
  entry: TreeEntry;
  path: string;
  onChoose: (path: string) => void;
}

function Row({ entry: { file, name, folder, attached }, path, onChoose }: RowProps) {
  const isCurrent = file.path === path;
  // A skill is open when it is read, or one of its own files is.
  const isOpen = isCurrent || attached.some((each) => each.file.path === path);
  return (
    <li>
      <button
        type="button"
        className="fx-file"
        title={file.path}
        data-path={file.path}
        data-holds={attached.map((each) => each.file.path).join('\n') || undefined}
        aria-current={isCurrent ? 'true' : undefined}
        aria-expanded={attached.length > 0 ? isOpen : undefined}
        onClick={() => {
          onChoose(file.path);
        }}
      >
        {name}
        {folder ? <small>{folder}</small> : null}
      </button>
      {isOpen && attached.length > 0 ? (
        <ul>
          {attached.map((each) => (
            <Row key={each.file.path} entry={each} path={path} onChoose={onChoose} />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

/** The files by kind. A folded group draws nothing, so that 300 files stay light. */
export const FileTree = memo(function FileTree({
  groups,
  open,
  path,
  onToggle,
  onChoose,
  ref,
}: {
  groups: readonly TreeGroup[];
  open: ReadonlySet<FileKind>;
  /** The file that is read; empty when none is. */
  path: string;
  onToggle: (kind: FileKind) => void;
  onChoose: (path: string) => void;
  ref?: Ref<HTMLElement>;
}) {
  const { t } = useI18n();
  return (
    <nav className="fx-tree" aria-label={t('setups.files.tree')} ref={ref}>
      {groups.map(({ kind, entries }) => (
        <div key={kind}>
          <button
            type="button"
            className="fx-group"
            aria-expanded={open.has(kind)}
            onClick={() => {
              onToggle(kind);
            }}
          >
            <i
              className="fx-bead"
              style={{ '--bead': beadColors[kind] } as CSSProperties}
              aria-hidden="true"
            />
            {t(`setups.kind.${kind}`)}
            <span className="fx-count">{entries.length}</span>
            <Icon icon="chevronDown" size="sm" />
          </button>
          {open.has(kind) ? (
            <ul>
              {entries.map((entry) => (
                <Row key={entry.file.path} entry={entry} path={path} onChoose={onChoose} />
              ))}
            </ul>
          ) : null}
        </div>
      ))}
    </nav>
  );
});
