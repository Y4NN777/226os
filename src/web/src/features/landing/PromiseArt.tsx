import type { ReactNode } from 'react';

/** The four promises of the landing, in their order on the page. */
export const promises = ['verified', 'local', 'pseudonym', 'profile'] as const;
/** One promise of the landing. */
export type PromiseId = (typeof promises)[number];

const INK = '#16220e';
const PAPER = '#fbfaf4';
const LINE = '#d9dccd';
const LIME = '#bde874';
const LEAF = '#4d721d';
const CREAM = '#ecdfc2';
const CLAY = '#d98a3d';

/** A line of text that nobody reads: the drawings stand for a page, they do not imitate one. */
function Line({ x, y, w, fill = LINE }: { x: number; y: number; w: number; fill?: string }) {
  return <rect x={x} y={y} width={w} height="7" rx="3.5" fill={fill} />;
}

/** An accepted answer: its check, its numbered sources, the day it was read again. */
const verified = (
  <>
    <rect x="46" y="24" width="138" height="112" rx="14" fill={PAPER} />
    <Line x={62} y={42} w={78} fill={INK} />
    <Line x={62} y={58} w={104} />
    <Line x={62} y={72} w={90} />
    {[CLAY, '#2a6cb0', '#8f3d74'].map((fill, i) => (
      <g key={fill}>
        <rect x={62 + i * 26} y="92" width="20" height="20" rx="6" fill={fill} />
        <text x={72 + i * 26} y="106" textAnchor="middle" fill="#fff" fontSize="12">
          {i + 1}
        </text>
      </g>
    ))}
    <g transform="translate(146 88)">
      <rect width="28" height="28" rx="7" fill={CREAM} />
      <path d="M0 7a7 7 0 0 1 7-7h14a7 7 0 0 1 7 7v3H0z" fill={CLAY} />
      <path d="m8 19 4 4 8-8" fill="none" stroke={INK} strokeWidth="3" />
    </g>
    <circle cx="46" cy="36" r="21" fill={LIME} />
    <path d="m36 37 7 7 14-15" fill="none" stroke={INK} strokeWidth="5" />
  </>
);

/** Greetings in Mooré, Hausa, Bambara, Wolof, Swahili and Twi: what is said, where its bubble sits, its colours. */
const greetings = [
  { text: 'Ne y yibeoogo', x: 16, y: 14, w: 116, fill: CREAM, ink: INK },
  { text: 'Sannu', x: 140, y: 14, w: 62, fill: LIME, ink: INK },
  { text: 'I ni ce', x: 16, y: 56, w: 66, fill: CLAY, ink: INK },
  { text: 'Nanga def', x: 90, y: 56, w: 92, fill: '#1a7a70', ink: '#fff' },
  { text: 'Habari', x: 38, y: 98, w: 68, fill: '#2a6cb0', ink: '#fff' },
  { text: 'Akwaaba', x: 114, y: 98, w: 86, fill: CREAM, ink: INK },
] as const;

/** Six languages talking at once, over a network with two bars out of four. */
const local = (
  <>
    {greetings.map(({ text, x, y, w, fill, ink }) => (
      <g key={text} transform={`translate(${String(x)} ${String(y)})`}>
        <rect width={w} height="28" rx="14" fill={fill} />
        <path d="M14 24h14l-12 12z" fill={fill} />
        <text x={w / 2} y="19" textAnchor="middle" fill={ink} fontSize="14">
          {text}
        </text>
      </g>
    ))}
    {[7, 12, 17, 22].map((h, i) => (
      <rect
        key={h}
        x={174 + i * 8}
        y={153 - h}
        width="5.5"
        height={h}
        rx="2"
        fill={i < 2 ? LIME : 'rgb(255 255 255 / 0.25)'}
      />
    ))}
  </>
);

/** A card with a made-up face and a pseudonym; the line of the real name stays empty, and each detail has its switch. */
const pseudonym = (
  <>
    <rect x="32" y="22" width="156" height="116" rx="16" fill={PAPER} />
    <clipPath id="lp-art-face">
      <circle cx="70" cy="60" r="25" />
    </clipPath>
    <g clipPath="url(#lp-art-face)">
      <rect x="45" y="35" width="50" height="50" fill={LEAF} />
      <path d="M45 35h50v13H45z" fill={CLAY} />
      <path d="m45 48 8.3-9 8.4 9 8.3-9 8.3 9 8.4-9 8.3 9z" fill={INK} />
      <path d="M58 60h9M73 60h9" stroke={CREAM} strokeWidth="5" />
      <path d="M70 62v9M63 77h14" stroke={LIME} strokeWidth="4" />
    </g>
    <text x="103" y="56" fill={INK} fontSize="13.5">
      @kinkeliba
    </text>
    <rect
      x="106.5"
      y="67.5"
      width="64"
      height="13"
      rx="6.5"
      fill="none"
      stroke="#a9ad9c"
      strokeDasharray="4 4"
    />
    {[true, false].map((on, i) => (
      <g key={String(on)} transform={`translate(0 ${String(i * 20)})`}>
        <Line x={48} y={101} w={on ? 74 : 56} />
        <rect x="146" y="97" width="28" height="15" rx="7.5" fill={on ? LEAF : '#b9bdac'} />
        <circle cx={on ? 166.5 : 153.5} cy="104.5" r="5.5" fill="#fff" />
      </g>
    ))}
  </>
);

/** A profile under its cloth: the projects one built, and the days one worked on them. */
const profile = (
  <>
    <clipPath id="lp-art-card">
      <rect x="30" y="20" width="160" height="122" rx="16" />
    </clipPath>
    <g clipPath="url(#lp-art-card)">
      <rect x="30" y="20" width="160" height="122" fill={PAPER} />
      <rect x="30" y="20" width="160" height="34" fill={CLAY} />
      {[0, 1, 2, 3, 4].map((i) => (
        <g key={i} transform={`translate(${String(34 + i * 34)} 20)`}>
          <rect width="14" height="34" fill={i % 2 ? LEAF : INK} />
          <path d="m7 6 5 5-5 5-5-5zM7 19l5 5-5 5-5-5z" fill={CREAM} />
        </g>
      ))}
    </g>
    <circle cx="58" cy="58" r="17" fill={LIME} stroke={PAPER} strokeWidth="4" />
    <path d="M50 64a8 8 0 0 1 16 0" fill={INK} />
    <circle cx="58" cy="53" r="4.5" fill={INK} />
    <Line x={84} y={62} w={62} fill={INK} />
    {['#2a6cb0', '#8f3d74', '#1a7a70'].map((fill, i) => (
      <g key={fill} transform={`translate(${String(44 + i * 46)} 82)`}>
        <rect width="40" height="24" rx="6" fill={fill} />
        <path
          d={['M8 16l8-8 8 8 8-8', 'M9 8v8M18 8v8M27 8v8', 'M8 12h24M20 6v12'][i]}
          fill="none"
          stroke={CREAM}
          strokeWidth="3"
        />
      </g>
    ))}
    {[1, 3, 2, 0, 3, 1, 2, 3, 0, 2, 3].map((level, i) => (
      <rect
        key={i}
        x={44 + i * 12.1}
        y="116"
        width="9"
        height="9"
        rx="2.5"
        fill={[LINE, '#cfe8a3', '#93bd55', LEAF][level]}
      />
    ))}
  </>
);

const scenes: Record<PromiseId, { ground: string; drawing: ReactNode }> = {
  verified: { ground: '#24401f', drawing: verified },
  local: { ground: '#5b2c1d', drawing: local },
  pseudonym: { ground: '#34306b', drawing: pseudonym },
  profile: { ground: '#0f4340', drawing: profile },
};

/** The picture beside a promise. Decorative: the title and the sentence already say it. */
export function PromiseArt({ id }: { id: PromiseId }) {
  const { ground, drawing } = scenes[id];
  return (
    <svg
      className="lp-promise-art"
      viewBox="0 0 220 160"
      preserveAspectRatio="xMidYMid meet"
      style={{ background: ground }}
      fontWeight="650"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {drawing}
    </svg>
  );
}
