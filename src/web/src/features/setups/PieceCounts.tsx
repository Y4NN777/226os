import { useI18n } from '../../i18n/I18nProvider';
import { pieceKinds, type Pieces } from './types';

/** « 8 Agents », « 1 Hook »: one quiet pill per kind that the setup has, nothing for the others. */
export function PieceCounts({ pieces }: { pieces: Pieces }) {
  const { t } = useI18n();
  return pieceKinds
    .filter((kind) => pieces[kind] > 0)
    .map((kind) => (
      <span key={kind} className="setups-piece">
        <b>{pieces[kind]}</b> {t(`setups.piece.${kind}.${pieces[kind] > 1 ? 'many' : 'one'}`)}
      </span>
    ));
}
