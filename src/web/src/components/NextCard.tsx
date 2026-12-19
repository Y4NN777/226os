import { ArrowRightIcon } from './icons';
import { RouterAnchor } from './RouterAnchor';
import './reading.css';

/** The way on at the end of a page: what it is, then its title, on one large link. */
export function NextCard({
  href,
  kicker,
  title,
  lang,
}: {
  href: string;
  kicker: string;
  title: string;
  /** Original language of the title when it is user content. */
  lang?: string | undefined;
}) {
  return (
    <RouterAnchor href={href} className="read-next">
      <span className="read-next-text">
        <span className="read-next-kicker">{kicker}</span> <strong lang={lang}>{title}</strong>
      </span>
      <ArrowRightIcon />
    </RouterAnchor>
  );
}
