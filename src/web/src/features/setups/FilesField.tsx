import { Button } from '@astryxdesign/core/Button';
import { useId, useRef, useState, type Ref } from 'react';
import { useI18n } from '../../i18n/I18nProvider';
import type { MessageKey } from '../../i18n/messages';
import { countPieces } from './classify';
import { PieceCounts } from './PieceCounts';
import { readImport, type ImportResult } from './readImport';
import type { SetupFile } from './types';
import { ImportError } from './zip';

const FEW_KEPT = 8;
const FEW_ASIDE = 6;

/** A list of paths, short at first: a setup can have hundreds of files. */
function Paths({ lines, few }: { lines: readonly string[]; few: number }) {
  const { t } = useI18n();
  const [isWhole, setWhole] = useState(false);
  const rest = lines.length - few;
  return (
    <>
      <ul className="setups-paths">
        {(isWhole ? lines : lines.slice(0, few)).map((line, index) => (
          <li key={index}>{line}</li>
        ))}
      </ul>
      {rest > 0 && !isWhole ? (
        <div>
          <Button
            variant="ghost"
            size="sm"
            label={t('setups.import.more', { n: rest })}
            onClick={() => {
              setWhole(true);
            }}
          />
        </div>
      ) : null}
    </>
  );
}

/** The files already on the site, which stay as long as no others are chosen. */
function Published({ files }: { files: readonly SetupFile[] }) {
  const { t } = useI18n();
  return (
    <>
      <p className="setups-note">
        {t(`setups.import.published.${files.length > 1 ? 'many' : 'one'}`, { n: files.length })}
      </p>
      <Paths lines={files.map(({ path }) => path)} few={FEW_KEPT} />
    </>
  );
}

/** What would be published and what stays out, each with its reason. */
function Summary({ result }: { result: ImportResult }) {
  const { t } = useI18n();
  const { kept, setAside } = result;
  return (
    <>
      {kept.length > 0 ? (
        <>
          <div className="ui-meta">
            <PieceCounts pieces={countPieces(kept.map(({ kind }) => kind))} />
            <span>
              {t(`setups.import.kept.${kept.length > 1 ? 'many' : 'one'}`, { n: kept.length })}
            </span>
          </div>
          <Paths lines={kept.map(({ path }) => path)} few={FEW_KEPT} />
        </>
      ) : null}
      {setAside.length > 0 ? (
        <>
          <h3>
            {t(`setups.import.aside.${setAside.length > 1 ? 'many' : 'one'}`, {
              n: setAside.length,
            })}
          </h3>
          <Paths
            lines={setAside.map(({ path, reason }) => `${path} (${t(`setups.aside.${reason}`)})`)}
            few={FEW_ASIDE}
          />
        </>
      ) : null}
    </>
  );
}

/**
 * A folder or a zip, read in the browser: the two lists are shown before anything is sent. `refusedPaths` are the files
 * that the server named in its refusal; one button sets them aside.
 */
export function FilesField({
  result,
  isEdit,
  published,
  error,
  refusedPaths,
  zoneRef,
  onChange,
}: {
  result: ImportResult | null;
  /** The setup is on the site already: the button of the form saves, it does not publish. */
  isEdit: boolean;
  /** The files of the setup being edited, while they stay. */
  published: readonly SetupFile[];
  error?: MessageKey | undefined;
  refusedPaths: readonly string[];
  /** Takes the focus when this field is the one to correct. */
  zoneRef: Ref<HTMLDivElement>;
  onChange: (result: ImportResult | null) => void;
}) {
  const { t } = useI18n();
  const folderRef = useRef<HTMLInputElement>(null);
  const zipRef = useRef<HTMLInputElement>(null);
  const errorId = useId();
  const [isReading, setReading] = useState(false);
  const [failure, setFailure] = useState<MessageKey | null>(null);
  /** The latest choice: an earlier one that ends later is dropped. */
  const turn = useRef(0);

  const read = async (input: HTMLInputElement) => {
    const files = [...(input.files ?? [])];
    // Choosing the same folder again, once corrected, must count as a change.
    input.value = '';
    if (files.length === 0) return;
    turn.current += 1;
    const mine = turn.current;
    setFailure(null);
    setReading(true);
    onChange(null);
    let next: ImportResult | null = null;
    let problem: MessageKey | null = null;
    try {
      next = await readImport(files);
      if (next.kept.length === 0) problem = 'setups.err.files.none';
    } catch (reason) {
      problem = `setups.err.files.${reason instanceof ImportError ? reason.code : 'unreadable'}`;
    }
    if (turn.current !== mine) return;
    setReading(false);
    setFailure(problem);
    onChange(next);
  };

  const message = refusedPaths.length
    ? t('setups.err.files.refused', { paths: refusedPaths.join(', ') })
    : (failure ?? error)
      ? t((failure ?? error) as MessageKey)
      : '';
  return (
    <div className="setups-import">
      <div
        className="setups-drop"
        role="group"
        aria-label={t('setups.from.files')}
        aria-describedby={errorId}
        data-invalid={message !== ''}
        ref={zoneRef}
        tabIndex={-1}
      >
        <Button
          label={t('setups.import.folder')}
          onClick={() => {
            folderRef.current?.click();
          }}
        />
        <Button
          label={t('setups.import.zip')}
          onClick={() => {
            zipRef.current?.click();
          }}
        />
        <input
          ref={(node) => {
            folderRef.current = node;
            node?.setAttribute('webkitdirectory', '');
          }}
          type="file"
          multiple
          hidden
          data-testid="setups-folder"
          onChange={(event) => void read(event.currentTarget)}
        />
        <input
          ref={zipRef}
          type="file"
          accept=".zip"
          hidden
          data-testid="setups-zip"
          onChange={(event) => void read(event.currentTarget)}
        />
        <p className="setups-note">
          {t(isEdit ? 'setups.import.hint.edit' : 'setups.import.hint')}
        </p>
      </div>
      <p className="setups-error" id={errorId} role="alert" hidden={message === ''}>
        {message}
      </p>
      {refusedPaths.length > 0 && result ? (
        <div>
          <Button
            size="sm"
            label={t('setups.import.drop')}
            onClick={() => {
              onChange({
                kept: result.kept.filter(({ path }) => !refusedPaths.includes(path)),
                setAside: [
                  ...refusedPaths.map((path) => ({ path, reason: 'refused' as const })),
                  ...result.setAside,
                ],
              });
            }}
          />
        </div>
      ) : null}
      <div className="setups-import" role="status">
        {isReading ? <p className="setups-note">{t('setups.import.reading')}</p> : null}
        {result ? <Summary result={result} /> : null}
        {published.length > 0 && !isReading ? <Published files={published} /> : null}
      </div>
    </div>
  );
}
