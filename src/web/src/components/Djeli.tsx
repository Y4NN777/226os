import { useId } from 'react';
import './djeli.css';

/** What the agent is doing: the eyes and the headband move while it searches, a brow rises when it has no source. */
export type DjeliState = 'normal' | 'thinking' | 'doubt';

/** Threads of the headband, in weaving order. */
const THREADS = [
  '#bde874',
  '#16220e',
  '#f0c987',
  '#c67c35',
  '#16220e',
  '#bde874',
  '#4d8a2a',
  '#16220e',
  '#f0c987',
  '#c67c35',
  '#16220e',
  '#bde874',
] as const;
/** Twelve more threads wait on the left: they enter when the headband moves by one repeat. */
const THREAD_COUNT = 34;

/**
 * Djéli, the agent: a woven face. The griot keeps the memory and says from whom a word comes.
 * Each head clips with its own ids: a shared id loses its shape as soon as the head that owns it
 * leaves the page. Decorative unless `label` makes it the only name of its control.
 */
export function Djeli({
  size = 'full',
  state = 'normal',
  label,
  className,
}: {
  /** `mini` is the one-colour form that follows the text colour. */
  size?: 'full' | 'mini';
  state?: DjeliState;
  label?: string;
  className?: string;
}) {
  // useId may contain characters that are not safe inside url(#…).
  const id = useId().replace(/[^\w-]/g, '');
  const named = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true };
  const classes = ['dj', size === 'mini' ? 'dj-mini' : '', className ?? ''].filter(Boolean);

  if (size === 'mini') {
    return (
      <svg className={classes.join(' ')} viewBox="0 0 24 24" focusable="false" {...named}>
        <path d="M3.2 6.5Q12-1.5 20.8 6.5L20 9.2H4z" />
        <path d="M4.2 10.6H19.8L18.7 16.5Q17.4 22.5 12 23.5 6.6 22.5 5.3 16.5z" />
        <path
          className="dj-cut"
          d="M7 13.3l2-1.2 2 1.2-2 1.2zM13 13.3l2-1.2 2 1.2-2 1.2zM9.7 18.6Q12 20.4 14.3 18.6L12 19.2z"
        />
      </svg>
    );
  }

  const cap = `dj-cap-${id}`;
  const face = `dj-face-${id}`;
  return (
    <svg
      className={classes.join(' ')}
      data-state={state}
      viewBox="0 0 120 150"
      focusable="false"
      {...named}
    >
      <defs>
        <clipPath id={cap}>
          <path d="M14 52Q18 8 60 6 102 8 106 52L100 62H20z" />
        </clipPath>
        <clipPath id={face}>
          <path d="M22 60H98L95 98Q88 138 60 144 32 138 25 98z" />
        </clipPath>
      </defs>
      <g fill="none" stroke="#bde874" strokeWidth="4">
        <circle cx="17" cy="92" r="7" />
        <circle cx="103" cy="92" r="7" />
      </g>
      <g clipPath={`url(#${face})`}>
        <rect x="20" y="58" width="80" height="90" fill="#c9803c" />
        <path d="M60 58H100V148H60z" fill="#a9632a" />
        <path d="M56 78H64L68 108 60 113 52 108z" fill="#8a4c1d" />
        <path
          d="M28 112l7-6 7 6M28 120l7-6 7 6M78 112l7-6 7 6M78 120l7-6 7 6"
          fill="none"
          stroke="#f0c987"
          strokeWidth="3"
        />
      </g>
      <g stroke="#2b1608" strokeWidth="5" strokeLinecap="round" fill="none">
        <path className="dj-brow-left" d="M31 76L50 73" />
        <path className="dj-brow-right" d="M89 76L70 73" />
      </g>
      <g className="dj-eyes">
        <path d="M28 88Q40 78 52 88 40 97 28 88zM68 88Q80 78 92 88 80 97 68 88z" fill="#fff6e2" />
        <g className="dj-pupils" fill="#16220e">
          <circle cx="40" cy="88" r="4.5" />
          <circle cx="80" cy="88" r="4.5" />
        </g>
      </g>
      <path
        d={
          state === 'doubt'
            ? 'M48 127Q60 121 72 126 60 124 48 127z'
            : 'M46 123Q60 133 74 123 60 128 46 123z'
        }
        fill="#3a1d0c"
      />
      <g clipPath={`url(#${cap})`}>
        <rect width="120" height="66" fill="#16220e" />
        <g className="dj-threads">
          {Array.from({ length: THREAD_COUNT }, (_, i) => {
            const x = i * 10 - 120;
            return (
              <path
                key={i}
                d={`M${String(x - 40)} 66L${String(x - 16)} 0h10L${String(x - 30)} 66z`}
                fill={THREADS[i % THREADS.length]}
              />
            );
          })}
        </g>
        <path d="M0 48H120V66H0z" fill="#16220e" />
        <path d="M0 50H120" stroke="#bde874" strokeWidth="2" />
        <path
          d="M20 53l5 4.5-5 4.5-5-4.5zM36 53l5 4.5-5 4.5-5-4.5zM84 53l5 4.5-5 4.5-5-4.5zM100 53l5 4.5-5 4.5-5-4.5z"
          fill="#f0c987"
        />
      </g>
      <path
        className="dj-stone"
        d="M60 44l10 12-10 12-10-12z"
        fill="#bde874"
        stroke="#16220e"
        strokeWidth="3"
      />
    </svg>
  );
}
