import { Icon } from '@astryxdesign/core/Icon';
import { ToggleButton, ToggleButtonGroup } from '@astryxdesign/core/ToggleButton';
import { useI18n } from '../i18n/I18nProvider';
import { GridIcon, ListIcon } from './icons';
import { parseView, type ListView } from './useListView';

/**
 * The cards / list switch of a results line. Two toggle buttons with `aria-pressed`, one always
 * pressed: pressing the current one does nothing. Targets are 44px (see `.ui-view-toggle`).
 */
export function ViewToggle({
  value,
  onChange,
}: {
  value: ListView;
  onChange: (next: ListView) => void;
}) {
  const { t } = useI18n();
  return (
    <ToggleButtonGroup
      className="ui-view-toggle"
      label={t('view.label')}
      value={value}
      onChange={(next) => {
        const view = parseView(next);
        if (view && view !== value) onChange(view);
      }}
    >
      <ToggleButton
        value="cards"
        label={t('view.cards')}
        tooltip={t('view.cards')}
        icon={<Icon icon={GridIcon} />}
        isIconOnly
      />
      <ToggleButton
        value="list"
        label={t('view.list')}
        tooltip={t('view.list')}
        icon={<Icon icon={ListIcon} />}
        isIconOnly
      />
    </ToggleButtonGroup>
  );
}
