import { Weave } from '../landing/weave';
import { needFamily, needOf } from './needs';
import './discover.css';

/** The cloth of an entry, woven from its name and what it serves. Decorative: the name is written beside it. */
export function ResourceTile({
  name,
  category,
  size = 'md',
}: {
  name: string;
  category: string;
  size?: 'md' | 'lg';
}) {
  const need = needOf(category);
  return (
    <span className={`discover-tile discover-tile-${size}`} aria-hidden="true">
      <Weave name={name} subjects={need ? [needFamily[need]] : []} width={120} height={120} />
    </span>
  );
}
