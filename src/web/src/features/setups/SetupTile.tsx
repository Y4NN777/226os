import { NetworkIcon } from '../../components/icons';
import '../../components/thumbnail.css';
import type { TopicFamily } from '../../components/tagOptions';
import { trades, type TradeId } from '../home/trades';
import { subjectsOf, Weave } from '../landing/weave';
import { pieceKinds, type PieceKind, type SetupSummary } from './types';

const WIDTH = 168;
const HEIGHT = 126;
/** A few pieces of a kind are enough to tell it: one big family must not hide the others. */
const PER_KIND = 12;
const MOST = 28;

const beadColors: Record<PieceKind, string> = {
  agents: '#b8e04a',
  skills: '#ecdfc2',
  rules: '#e39a4c',
  hooks: '#d987b8',
  mcp: '#7fb3e6',
  commands: '#8fd0c4',
};

/** The families that colour the cloth of a setup: agents first, then the fields of work of its author. */
export function setupSubjects(professions: readonly TradeId[]): TopicFamily[] {
  const firstTags = professions.flatMap(
    (id) => trades.find((trade) => trade.id === id)?.tags[0] ?? [],
  );
  return subjectsOf(['agents', ...firstTags]).slice(0, 2);
}

/**
 * The thumbnail of a setup: its cloth, and one bead per piece, up to 12 of a kind and 28 in all. A chosen cover is seen
 * whole, with a medallion in place of the beads. Decorative: the row writes the exact counts.
 */
export function SetupTile({
  setup,
}: {
  setup: Pick<SetupSummary, 'title' | 'pieces' | 'professions' | 'cover'>;
}) {
  const beads = pieceKinds
    .flatMap((kind) => Array<PieceKind>(Math.min(setup.pieces[kind], PER_KIND)).fill(kind))
    .slice(0, MOST);
  const columns = Math.min(7, Math.max(3, Math.ceil(Math.sqrt(beads.length * 1.6))));
  const lines = Math.ceil(beads.length / columns);
  const step = Math.min(108 / columns, 82 / lines);
  const left = WIDTH / 2 - ((Math.min(columns, beads.length) - 1) * step) / 2;
  const top = HEIGHT / 2 - ((lines - 1) * step) / 2;
  return (
    <span className="setups-tile" aria-hidden="true">
      <Weave
        name={setup.title}
        subjects={setupSubjects(setup.professions)}
        cover={setup.cover}
        width={WIDTH}
        height={HEIGHT}
      />
      {setup.cover ? (
        <span className="thumb-mark">
          <NetworkIcon />
        </span>
      ) : beads.length > 0 ? (
        <svg
          className="setups-beads"
          viewBox={`0 0 ${String(WIDTH)} ${String(HEIGHT)}`}
          preserveAspectRatio="xMidYMid meet"
        >
          <rect x="22" y="14" width="124" height="98" rx="14" fill="#141c15" />
          {beads.map((kind, index) => (
            <circle
              key={index}
              cx={(left + (index % columns) * step).toFixed(1)}
              cy={(top + Math.floor(index / columns) * step).toFixed(1)}
              r={Math.min(step * 0.36, 13).toFixed(1)}
              fill={beadColors[kind]}
            />
          ))}
        </svg>
      ) : null}
    </span>
  );
}
