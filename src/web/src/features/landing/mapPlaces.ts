import { DOTS } from './globeData';
import { motifPaint, motifPath, type Motif } from './weave';

/** A place in the units of the map drawing. */
export type Point = readonly [x: number, y: number];

/** The part of the drawing that is shown, in its own units. */
export const VIEW = { x: 214, y: 216, width: 568, height: 602 } as const;

/**
 * Same projection as `globeData.ts` (orthographic, camera at 4° N, 17° E, radius 470), so a
 * place falls where the dots say it is.
 */
export function projectPoint(latitude: number, longitude: number): Point {
  const radians = Math.PI / 180;
  const lat = latitude * radians;
  const lon = (longitude - 17) * radians;
  const camera = 4 * radians;
  return [
    501 + 470 * Math.cos(lat) * Math.sin(lon),
    500.5 -
      470 * (Math.cos(camera) * Math.sin(lat) - Math.sin(camera) * Math.cos(lat) * Math.cos(lon)),
  ];
}

/**
 * One label point per country [latitude, longitude], to a tenth of a degree: LABEL_Y and LABEL_X of
 * Natural Earth 1:50m admin-0 countries (public domain). A country, never where a person is.
 */
const COUNTRIES: Readonly<Record<string, Point>> = {
  AO: [-12.2, 18.0],
  BF: [12.7, -1.4],
  BI: [-3.3, 29.9],
  BJ: [10.3, 2.4],
  BW: [-22.1, 24.2],
  CD: [-1.9, 23.5],
  CF: [7.0, 20.9],
  CG: [0.1, 15.9],
  CI: [7.5, -5.6],
  CM: [4.6, 12.5],
  CV: [15.1, -23.6],
  DJ: [12.0, 42.5],
  DZ: [27.4, 2.8],
  EG: [26.2, 29.4],
  ER: [15.8, 38.3],
  ET: [8.0, 39.1],
  GA: [-0.4, 11.8],
  GH: [7.7, -1.0],
  GM: [13.6, -15.0],
  GN: [10.6, -10.0],
  GQ: [2.3, 9.0],
  GW: [12.2, -14.5],
  KE: [0.5, 37.9],
  KM: [-11.7, 43.3],
  LR: [6.4, -9.5],
  LS: [-29.5, 28.2],
  LY: [26.6, 18.0],
  MA: [31.7, -7.2],
  MG: [-18.6, 46.7],
  ML: [18.7, -2.0],
  MR: [19.6, -9.7],
  MU: [-20.3, 57.6],
  MW: [-13.4, 33.6],
  MZ: [-13.9, 37.8],
  NA: [-20.6, 17.1],
  NE: [17.4, 9.5],
  NG: [9.4, 7.5],
  RW: [-1.9, 30.1],
  SC: [-4.7, 55.5],
  SD: [16.3, 29.3],
  SL: [8.6, -11.8],
  SN: [15.1, -14.8],
  SO: [3.6, 45.2],
  SS: [7.2, 30.4],
  ST: [1.0, 7.0],
  SZ: [-26.5, 31.5],
  TD: [15.1, 18.6],
  TG: [8.8, 1.1],
  TN: [33.7, 9.0],
  TZ: [-6.1, 35.0],
  UG: [2.0, 32.9],
  ZA: [-29.7, 23.7],
  ZM: [-14.7, 26.4],
  ZW: [-18.9, 29.9],
};

/** Where a country is on the map; null when it is not on it, or not given. */
export function countryPoint(code: string | null | undefined): Point | null {
  const place = code && Object.hasOwn(COUNTRIES, code) ? COUNTRIES[code] : undefined;
  return place ? projectPoint(place[0], place[1]) : null;
}

/** The strips of the cloth across the continent: colour, motif, width in columns of dots. */
const STRIPS: readonly (readonly [color: string, motif: Motif, columns: number])[] = [
  ['#bde874', 'diamond', 3],
  ['#f0c987', 'dashes', 2],
  ['#4d8a2a', 'chevron', 4],
  ['#c67c35', 'diamond', 2],
  ['#bde874', 'steps', 3],
  ['#f0c987', 'cross', 1],
  ['#2f8f80', 'chevron', 3],
  ['#c67c35', 'dashes', 2],
  ['#4d8a2a', 'diamond', 4],
  ['#f0c987', 'steps', 2],
  ['#b5533f', 'points', 2],
];
const COLUMN = 10;
const FIRST_COLUMN = 220;
const MARK = 3.5;

/** `DOTS` back as points: each `M` opens a row, each `m` steps along it. */
function dots(): Point[] {
  const points: Point[] = [];
  for (const row of DOTS.split('M').filter(Boolean)) {
    const [first = '', ...steps] = row.split('h0').filter(Boolean);
    const [startX = 0, y = 0] = first.split(' ').map(Number);
    let x = startX;
    points.push([x, y]);
    for (const step of steps) {
      x += parseFloat(step.slice(1));
      points.push([x, y]);
    }
  }
  return points;
}

/** The continent in strips, each one path: some 1 700 marks cost some thirty elements. */
export function wovenBands() {
  const marks = new Map<number, string[]>();
  for (const [x, y] of dots()) {
    let column = Math.floor((x - FIRST_COLUMN) / COLUMN);
    let band = 0;
    for (;;) {
      const width = STRIPS[band % STRIPS.length]?.[2] ?? 1;
      if (column < width) break;
      column -= width;
      band += 1;
    }
    const motif = STRIPS[band % STRIPS.length]?.[1] ?? 'diamond';
    marks.set(band, [...(marks.get(band) ?? []), motifPath(motif, x, y, MARK)]);
  }
  return [...marks].map(([band, paths]) => {
    const [color, motif] = STRIPS[band % STRIPS.length] ?? ['#bde874', 'diamond'];
    return { band, count: paths.length, d: paths.join(''), paint: motifPaint(motif, color, MARK) };
  });
}

/** Where the card rests, as shares of the map: always at sea, all around the continent. */
const SPOTS: readonly Point[] = [
  [-0.03, 0.6],
  [0.66, 0.83],
  [0.04, 0.8],
  [0.72, 0.02],
  [-0.02, 0.02],
  [0.76, 0.66],
  [0.16, 0.62],
  [0.74, 0.8],
];

/**
 * Where the card goes, in pixels of its container, and the thread from its edge to the country, in
 * units of the drawing. Null while either has no size (hidden, not laid out yet): there is then no
 * ratio to compute, and a path full of NaN would be an error in the console.
 */
export function placeCard({
  box,
  card,
  point,
  spot,
  overhang,
}: {
  box: { width: number; height: number; drawingWidth: number; drawingHeight: number };
  card: { width: number; height: number };
  point: Point;
  spot: number;
  /** How far the card may go past the right edge, where the page has room for it. */
  overhang: number;
}): { x: number; y: number; thread: string } | null {
  const { width, height, drawingWidth, drawingHeight } = box;
  if (!(width > 0 && height > 0 && drawingWidth > 0 && drawingHeight > 0)) return null;
  const [shareX, shareY] = SPOTS[spot % SPOTS.length] ?? [0, 0];
  const x = Math.max(-overhang * 0.4, Math.min(shareX * width, width - card.width + overhang));
  const y = Math.max(0, Math.min(shareY * height, height - card.height));

  // The drawing is centred in its box and scaled to fit (preserveAspectRatio "meet").
  const unit = Math.max(VIEW.width / drawingWidth, VIEW.height / drawingHeight);
  const left = (width - VIEW.width / unit) / 2;
  const top = (drawingHeight - VIEW.height / unit) / 2;
  const centreX = VIEW.x + (x + card.width / 2 - left) * unit;
  const centreY = VIEW.y + (y + card.height / 2 - top) * unit;
  const dx = point[0] - centreX;
  const dy = point[1] - centreY;
  const reach = Math.min(
    ((card.width / 2) * unit) / Math.abs(dx || 1),
    ((card.height / 2) * unit) / Math.abs(dy || 1),
  );
  const edgeX = centreX + dx * reach;
  const edgeY = centreY + dy * reach;
  // A slight sag, like a thread that is not pulled tight.
  const bendX = (point[0] + edgeX) / 2 + (edgeY - point[1]) * 0.16;
  const bendY = (point[1] + edgeY) / 2 - (edgeX - point[0]) * 0.16;
  const pair = (a: number, b: number) => `${a.toFixed(1)} ${b.toFixed(1)}`;
  return {
    x: Math.round(x),
    y: Math.round(y),
    thread: `M${pair(point[0], point[1])}Q${pair(bendX, bendY)} ${pair(edgeX, edgeY)}`,
  };
}
