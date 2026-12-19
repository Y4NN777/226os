import { Weave } from '../landing/weave';
import { familiesOf } from './needs';
import './discover.css';

/** The cloth of an entry beside the title of its page, woven from its name and what it serves. Decorative: the name is written beside it. */
export function ResourceTile({ name, category }: { name: string; category: string }) {
  return (
    <span className={'discover-tile'} aria-hidden="true">
      <Weave name={name} subjects={familiesOf(category)} width={120} height={120} />
    </span>
  );
}
