import { useId } from 'react';
import type { components } from '../../api/schema';
import { FAMILY_COLORS, topicOf, type TopicFamily } from '../../components/tagOptions';

/** The motifs of the strips of Faso Dan Fani cloth, drawn as short paths. */
export type Motif =
  'diamond' | 'dashes' | 'steps' | 'chevron' | 'points' | 'bars' | 'dots' | 'cross';

const n = (value: number) => String(Math.round(value * 100) / 100);

/** One motif of half-size `a` centred on (x, y), as path data: many motifs join into one path. */
export function motifPath(motif: Motif, x: number, y: number, a: number): string {
  switch (motif) {
    case 'diamond':
      return `M${n(x)} ${n(y - a)}l${n(a)} ${n(a)} ${n(-a)} ${n(a)} ${n(-a)} ${n(-a)}z`;
    case 'dashes':
      return `M${n(x - a)} ${n(y - a * 0.45)}h${n(a * 2)}M${n(x - a)} ${n(y + a * 0.45)}h${n(a * 2)}`;
    case 'steps':
      return `M${n(x - a)} ${n(y - a * 0.7)}h${n(a)}v${n(a * 1.4)}h${n(a)}`;
    case 'chevron':
      return `M${n(x - a)} ${n(y + a / 2)}l${n(a)} ${n(-a)} ${n(a)} ${n(a)}`;
    case 'points':
      return `M${n(x)} ${n(y - a * 0.9)}l${n(a)} ${n(a * 1.8)}h${n(-a * 2)}z`;
    case 'bars':
      return `M${n(x - a * 0.6)} ${n(y - a * 0.8)}v${n(a * 1.6)}M${n(x + a * 0.6)} ${n(y - a * 0.8)}v${n(a * 1.6)}`;
    case 'dots': {
      const r = a * 0.72;
      return `M${n(x - r)} ${n(y)}a${n(r)} ${n(r)} 0 1 0 ${n(r * 2)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-r * 2)} 0z`;
    }
    case 'cross':
      return `M${n(x - a * 0.8)} ${n(y)}h${n(a * 1.6)}M${n(x)} ${n(y - a * 0.8)}v${n(a * 1.6)}`;
  }
}

const FILLED: readonly Motif[] = ['diamond', 'points', 'dots'];

/** How a path of motifs is painted: closed shapes are filled, open ones are drawn. */
export function motifPaint(motif: Motif, color: string, a: number) {
  return FILLED.includes(motif)
    ? { fill: color }
    : { fill: 'none', stroke: color, strokeWidth: a * 0.42 };
}

/** One motif per family, beside its colour: the motif carries what colour alone cannot. */
const FAMILY_MOTIFS: Record<TopicFamily, Motif> = {
  payment: 'diamond',
  messaging: 'dashes',
  maps: 'steps',
  api: 'chevron',
  security: 'points',
  code: 'bars',
  agents: 'dots',
  field: 'cross',
  data: 'bars',
  blockchain: 'diamond',
  devices: 'dashes',
  infrastructure: 'steps',
};

/** The families behind a list of tags, in order and without repeats; an unknown tag has none. */
export function subjectsOf(tags: readonly string[]): TopicFamily[] {
  return [...new Set(tags.flatMap((tag) => topicOf(tag)?.family ?? []))];
}

const NIGHT = '#141c15';
const LINEN = '#ecdfc2';
const THREAD = '#fff6e2';
/** The brand cloth, for anything without a known subject. */
const BRAND = ['#16220e', '#4d721d', '#bde874', '#c67c35', '#f0c987'] as const;
const BRAND_MOTIFS: readonly Motif[] = ['diamond', 'chevron', 'dashes', 'steps'];

/** One vertical band of the cloth, with its motif and the ink of the motif. */
export interface Band {
  x: number;
  width: number;
  fill: string;
  motif?: Motif;
  ink?: string;
}
type Strip = Omit<Band, 'x'>;

/** A small repeatable generator seeded by the name (FNV-1a, then xorshift): same name, same cloth. */
function seeded(name: string) {
  let state = 2166136261;
  for (const char of name)
    state = Math.imul(state ^ (char.codePointAt(0) ?? 0), 16777619) >>> 0 || 1;
  return (max: number) => {
    state ^= state << 13;
    state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state % max;
  };
}

function subjectStrips(
  pick: (max: number) => number,
  subjects: readonly TopicFamily[],
  half: number,
) {
  const strips: Strip[] = [];
  const start = pick(subjects.length);
  let total = 0;
  for (let i = 0; total < half || i < subjects.length; i += 1) {
    const subject = subjects[(start + i) % subjects.length] ?? 'code';
    const fill = FAMILY_COLORS[subject];
    const motif = FAMILY_MOTIFS[subject];
    const group: Strip[] = [
      { width: 8 + pick(3) * 6, fill: NIGHT },
      { width: 5, fill: LINEN },
      { width: [34, 46, 60][pick(3)] ?? 46, fill, motif, ink: THREAD },
      { width: 5, fill: pick(2) ? LINEN : NIGHT },
    ];
    strips.push(...group);
    total += group.reduce((sum, strip) => sum + strip.width, 0);
  }
  return strips;
}

function brandStrips(pick: (max: number) => number, half: number) {
  const strips: Strip[] = [];
  let total = 0;
  while (total < half) {
    const width = [6, 10, 16, 26, 44, 64][pick(6)] ?? 16;
    const tone = pick(10) < 5 ? 0 : 1 + pick(4);
    const motif = width >= 26 ? BRAND_MOTIFS[pick(5)] : undefined;
    strips.push({
      width,
      fill: BRAND[tone] ?? NIGHT,
      ...(motif ? { motif, ink: BRAND[tone === 0 ? 4 : 0] } : {}),
    });
    total += width;
  }
  return strips;
}

/** The vertical strips of a cloth `width` wide, mirrored around its middle. */
export function weaveBands(
  name: string,
  subjects: readonly TopicFamily[] = [],
  width = 640,
): Band[] {
  const pick = seeded(name);
  const half = width / 2;
  const strips = subjects.length ? subjectStrips(pick, subjects, half) : brandStrips(pick, half);
  const scale = half / strips.reduce((sum, strip) => sum + strip.width, 0);
  const bands: Band[] = [];
  let x = 0;
  for (const strip of strips) {
    const scaled = strip.width * scale;
    bands.push({ ...strip, x, width: scaled }, { ...strip, x: width - x - scaled, width: scaled });
    x += scaled;
  }
  return bands;
}

/** The cover an author chose: which cloth, and the family that colours it. */
export type Cover = components['schemas']['Cover'];

/**
 * What to weave once the choice of the author is applied. Number 0 is the cloth of the name itself. The others do not
 * depend on capitals: a project takes its name from GitHub, which may not write it as its owner typed it.
 */
export function chosenCloth(
  name: string,
  subjects: readonly TopicFamily[],
  cover: Cover | null | undefined,
): { name: string; subjects: readonly TopicFamily[] } {
  if (!cover) return { name, subjects };
  return {
    name: cover.variant === 0 ? name : `${name.toLowerCase()}#${String(cover.variant)}`,
    subjects: cover.family ? [cover.family] : subjects,
  };
}

/**
 * A cloth for a name and its subjects, in place of a cover picture: nothing is loaded from
 * elsewhere. Decorative; each strip keeps its motifs in one path, so a page of covers stays light.
 */
export function Weave({
  name,
  subjects = [],
  cover,
  width = 640,
  height = 320,
  className,
}: {
  name: string;
  subjects?: readonly TopicFamily[];
  /** The choice of the author, when there is one. */
  cover?: Cover | null | undefined;
  width?: number;
  height?: number;
  className?: string;
}) {
  const cloth = chosenCloth(name, subjects, cover);
  const id = `weave-${useId().replace(/[^\w-]/g, '')}`;
  return (
    <svg
      className={className}
      viewBox={`0 0 ${String(width)} ${String(height)}`}
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <pattern id={id} width="5" height="5" patternUnits="userSpaceOnUse">
          <path d="M0 .5H5M0 3H5" stroke="#000" strokeOpacity=".17" />
          <path d="M.5 0V5M3 0V5" stroke="#fff" strokeOpacity=".09" />
        </pattern>
      </defs>
      {weaveBands(cloth.name, cloth.subjects, width).map((band) => {
        const a = Math.min(band.width * 0.27, 15);
        const marks: string[] = [];
        if (band.motif) {
          for (let y = a * 1.9; y < height + a; y += a * 3.1) {
            marks.push(motifPath(band.motif, band.x + band.width / 2, y, a));
          }
        }
        return (
          <g key={band.x}>
            <rect x={n(band.x)} width={n(band.width + 0.6)} height={height} fill={band.fill} />
            {band.motif ? (
              <path d={marks.join('')} {...motifPaint(band.motif, band.ink ?? THREAD, a)} />
            ) : null}
          </g>
        );
      })}
      <rect width={width} height={height} fill={`url(#${id})`} />
    </svg>
  );
}
