import { ListRow } from '../../components/List';
import { Meta, MetaItem } from '../../components/Meta';
import { PersonLabel } from '../../components/PersonLabel';
import { useI18n } from '../../i18n/I18nProvider';
import { PieceCounts } from './PieceCounts';
import { SetupTile } from './SetupTile';
import './setups.css';
import type { SetupSummary } from './types';

/** One setup in a `List`: beads, title, summary, the counts of its pieces, then fields, tools and author. */
export function SetupRow({ setup }: { setup: SetupSummary }) {
  const { t } = useI18n();
  const hasPieces = Object.values(setup.pieces).some((count) => count > 0);
  return (
    <ListRow
      title={setup.title}
      href={`/connect/facons/${setup.id}`}
      lead={<SetupTile setup={setup} />}
      excerpt={setup.summary}
      meta={
        <>
          {hasPieces ? (
            <Meta>
              <PieceCounts pieces={setup.pieces} />
            </Meta>
          ) : null}
          <Meta>
            {setup.professions.map((id) => (
              <MetaItem key={id}>{t(`feed.trade.${id}`)}</MetaItem>
            ))}
            <MetaItem>{setup.tools.join(', ')}</MetaItem>
            <MetaItem>
              <PersonLabel person={setup.author} />
            </MetaItem>
          </Meta>
        </>
      }
    />
  );
}
