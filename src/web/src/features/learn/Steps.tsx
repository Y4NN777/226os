import { RouterAnchor } from '../../components/RouterAnchor';
import { formatMinutes } from './present';
import type { SeriesSummary, TrainingSeries } from './queries';

type Step = TrainingSeries['lessons'][number];

/** The steps of a series in their order, whatever the order they were sent in. */
export function stepsOf(series: TrainingSeries): Step[] {
  return [...series.lessons].sort((a, b) => a.position - b.position);
}

/** The articles of a series as numbered links; `current` is the one being read. */
export function Steps({
  steps,
  lang,
  label,
  current,
}: {
  steps: readonly Step[];
  lang: SeriesSummary['lang'];
  label: string;
  current?: string;
}) {
  return (
    <ol className="learn-toc learn-steps" aria-label={label}>
      {steps.map((step, index) => (
        <li key={step.id}>
          <RouterAnchor
            href={`/apprendre/articles/${step.article_id}`}
            {...(step.article_id === current ? { 'aria-current': 'page' as const } : {})}
          >
            <span className="learn-step-n" aria-hidden="true">
              {index + 1}
            </span>
            <span lang={lang}>{step.title}</span>
            {step.duration_minutes ? (
              <span className="learn-step-m">{formatMinutes(step.duration_minutes)}</span>
            ) : null}
          </RouterAnchor>
        </li>
      ))}
    </ol>
  );
}
