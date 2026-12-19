import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { countryName } from '../../components/CountryCode';
import { RouterAnchor } from '../../components/RouterAnchor';
import { byPseudonym } from '../../components/personName';
import { usePerson } from '../../components/usePerson';
import { useI18n } from '../../i18n/I18nProvider';
import { ARCS, CITIES } from './globeData';
import { countryPoint, placeCard, VIEW, wovenBands } from './mapPlaces';
import type { Project } from './useLandingData';
import { subjectsOf, Weave } from './weave';

const BANDS = wovenBands();
const THREAD_COLORS = ['#d9f5a8', '#f0c987', '#9fd8cc'] as const;
/** Cities as small diamonds, in one path. */
const CITY_MARKS = CITIES.map(
  ([x, y]) => `M${String(x)} ${String(y - 4.6)}l4.6 4.6-4.6 4.6-4.6-4.6z`,
).join('');
/** How long the card stays on one project. */
const STAY_MS = 5200;

const matches = (query: string) => typeof matchMedia === 'function' && matchMedia(query).matches;

/** The continent as a cloth: strips of motifs, threads between cities. It never changes. */
function Cloth() {
  return (
    <>
      {BANDS.map(({ band, d, paint }) => (
        <path key={band} className="lp-band" d={d} style={{ ['--k' as string]: band }} {...paint} />
      ))}
      <g fill="none" strokeLinecap="round">
        {ARCS.map((d, i) => (
          <g
            key={d}
            style={{
              ['--i' as string]: i,
              // Spread, so that the shuttles never beat in step.
              ['--d' as string]: `${String(2600 + ((i * 137) % 1400))}ms`,
            }}
          >
            <path
              className="lp-arc"
              d={d}
              pathLength="1"
              stroke={THREAD_COLORS[i % THREAD_COLORS.length]}
            />
            {/* One thread in two has a shuttle: each one is a repaint on every frame. */}
            {i % 2 === 0 ? <path className="lp-shuttle" d={d} pathLength="1" /> : null}
          </g>
        ))}
      </g>
      <path className="lp-cities" d={CITY_MARKS} />
    </>
  );
}

/** Turns the map a little towards the pointer, for a mouse only and never under reduced motion. */
function useTilt(drawing: React.RefObject<SVGSVGElement | null>) {
  useEffect(() => {
    const hero = drawing.current?.closest<HTMLElement>('.lp-hero');
    if (!hero || !matches('(hover: hover)') || matches('(prefers-reduced-motion: reduce)')) return;
    let frame = 0;
    const onMove = (event: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const box = hero.getBoundingClientRect();
        if (!box.width || !box.height || !drawing.current) return;
        const x = (event.clientX - box.left) / box.width - 0.5;
        const y = (event.clientY - box.top) / box.height - 0.5;
        drawing.current.style.transform = `perspective(1400px) rotateY(${(x * 5).toFixed(2)}deg) rotateX(${(-y * 4).toFixed(2)}deg)`;
      });
    };
    hero.addEventListener('pointermove', onMove);
    return () => {
      cancelAnimationFrame(frame);
      hero.removeEventListener('pointermove', onMove);
    };
  }, [drawing]);
}

/** The owner's name as text: the whole card is already a link. */
function OwnerName({ owner }: { owner: Project['owner'] }) {
  return usePerson(byPseudonym(owner)).name;
}

/**
 * The hero's map (Natural Earth land, generated offline into `globeData.ts`), woven, with a card
 * that shows the given projects one at a time and a thread to the country each one names. The
 * country is the project's, never its owner's. The drawing is decorative; the card is a link. It
 * waits under the pointer or the focus, off screen and in a hidden tab, and does not travel under
 * reduced motion.
 */
export function Globe({ projects }: { projects: readonly Project[] }) {
  const { locale } = useI18n();
  const container = useRef<HTMLDivElement>(null);
  const drawing = useRef<SVGSVGElement>(null);
  const card = useRef<HTMLAnchorElement>(null);
  const held = useRef({ pointer: false, focus: false });
  const [turn, setTurn] = useState(0);
  const [place, setPlace] = useState<ReturnType<typeof placeCard>>(null);
  const [isFree, setFree] = useState(false);
  useTilt(drawing);

  const placed = projects.filter((project) => countryPoint(project.country_code) !== null);
  const countries = [...new Set(placed.map((project) => project.country_code))];
  const count = placed.length;
  const index = count > 0 ? turn % count : 0;
  const current = placed[index];
  const country = current?.country_code;

  useLayoutEffect(() => {
    const point = countryPoint(country);
    if (!point) return;
    const update = () => {
      if (!container.current || !drawing.current || !card.current) return;
      setPlace(
        placeCard({
          box: {
            width: container.current.clientWidth,
            height: container.current.clientHeight,
            drawingWidth: drawing.current.clientWidth,
            drawingHeight: drawing.current.clientHeight,
          },
          card: { width: card.current.offsetWidth, height: card.current.offsetHeight },
          point,
          spot: index,
          overhang: window.innerWidth > 1300 ? 56 : 0,
        }),
      );
    };
    update();
    window.addEventListener('resize', update);
    // The map takes its size after the fonts and the columns: follow the box, not only the window.
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    if (container.current) observer?.observe(container.current);
    return () => {
      window.removeEventListener('resize', update);
      observer?.disconnect();
    };
  }, [country, index]);

  // The first place is where the card appears; it glides only from there on.
  const hasPlace = place !== null;
  useEffect(() => {
    if (!hasPlace) return;
    const frame = requestAnimationFrame(() => {
      setFree(true);
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [hasPlace]);

  useEffect(() => {
    if (count < 2 || matches('(prefers-reduced-motion: reduce)')) return;
    const timer = window.setInterval(() => {
      const isLive = container.current?.closest('.lp-hero')?.getAttribute('data-live') !== 'false';
      if (!isLive || held.current.pointer || held.current.focus) return;
      setTurn((previous) => previous + 1);
    }, STAY_MS);
    return () => {
      window.clearInterval(timer);
    };
  }, [count]);

  return (
    <div ref={container} className="lp-globe">
      <svg
        ref={drawing}
        viewBox={`${String(VIEW.x)} ${String(VIEW.y)} ${String(VIEW.width)} ${String(VIEW.height)}`}
        aria-hidden="true"
        focusable="false"
      >
        <Cloth />
        {countries.map((code) => {
          const [x, y] = countryPoint(code) ?? [0, 0];
          return (
            <g key={code} className="lp-place" data-on={code === country}>
              <circle className="lp-place-wave" cx={x} cy={y} r="9" />
              <circle className="lp-place-dot" cx={x} cy={y} r="5.5" />
            </g>
          );
        })}
        {place ? (
          // Keyed by project: a new thread is drawn from the start.
          <path key={current?.id} className="lp-thread" d={place.thread} pathLength="1" />
        ) : null}
      </svg>
      {current ? (
        <RouterAnchor
          ref={card}
          href={`/build/${current.id}`}
          className="lp-map-card"
          data-placed={place ? (isFree ? 'free' : 'first') : 'no'}
          style={
            place ? { transform: `translate(${String(place.x)}px, ${String(place.y)}px)` } : {}
          }
          onPointerEnter={() => {
            held.current.pointer = true;
          }}
          onPointerLeave={() => {
            held.current.pointer = false;
          }}
          onFocus={() => {
            held.current.focus = true;
          }}
          onBlur={() => {
            held.current.focus = false;
          }}
        >
          <span key={current.id} className="lp-map-card-in">
            <Weave
              name={current.name}
              subjects={subjectsOf(current.technologies)}
              cover={current.cover}
              width={160}
              height={160}
            />
            <span>
              <b>{current.name}</b>
              <small>
                {countryName(current.country_code ?? '', locale)} ·{' '}
                <OwnerName owner={current.owner} />
              </small>
            </span>
          </span>
        </RouterAnchor>
      ) : null}
    </div>
  );
}
