import { useEffect, useId, useState } from 'react';
import { useI18n } from '../../i18n/I18nProvider';

/** The table of contents of an article, as a card: the section being read has a soft fill. */
export function Contents({ sections }: { sections: readonly { id: string; label: string }[] }) {
  const { t } = useI18n();
  const titleId = useId();
  const [current, setCurrent] = useState<string | null>(null);

  useEffect(() => {
    // Help only: without it the links still work.
    if (!('IntersectionObserver' in globalThis)) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const seen = entries.find((entry) => entry.isIntersecting);
        if (seen) setCurrent(seen.target.id);
      },
      { rootMargin: '-80px 0px -65% 0px' },
    );
    for (const { id } of sections) {
      const heading = document.getElementById(id);
      if (heading) observer.observe(heading);
    }
    return () => {
      observer.disconnect();
    };
  }, [sections]);

  return (
    <nav className="learn-card" aria-labelledby={titleId}>
      <h2 id={titleId}>{t('learn.article.toc')}</h2>
      <ul className="learn-toc">
        {sections.map(({ id, label }) => (
          <li key={id}>
            <a href={`#${id}`} {...(id === current ? { 'aria-current': 'true' as const } : {})}>
              {label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
