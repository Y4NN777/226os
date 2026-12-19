import { Selector } from '@astryxdesign/core/Selector';
import { TextInput } from '@astryxdesign/core/TextInput';
import { countryOptions } from '../../components/countries';
import { CoverField } from '../../components/CoverField';
import { useI18n } from '../../i18n/I18nProvider';
import type { MessageKey } from '../../i18n/messages';
import { errorStatus } from '../identity/validation';
import { subjectsOf, type Cover } from '../landing/weave';
import { levelKey, stageKey, timeKey } from './present';
import type { NeedCreate, Project } from './queries';
import { projectStages } from './routeSearch';

type FieldProps<T> = {
  value: T;
  onChange: (value: T) => void;
  error?: MessageKey | undefined;
};

/** How far the project is. Optional, like the licence and the country; the create and edit forms share the three. */
export function StageField({ value, onChange, error }: FieldProps<Project['stage']>) {
  const { t } = useI18n();
  return (
    <Selector
      label={t('build.form.stage')}
      options={projectStages.map((stage) => ({ value: stage, label: t(stageKey(stage)) }))}
      value={value}
      onChange={(picked) => {
        const stage = projectStages.find((candidate) => candidate === picked);
        if (stage) onChange(stage);
      }}
      {...errorStatus(error ? t(error) : undefined)}
    />
  );
}

/** The cover of the project, woven as `ProjectCover` weaves it. */
export function ProjectCoverField({
  name,
  technologies,
  value,
  onChange,
}: {
  name: string;
  technologies: readonly string[];
  value: Cover | null;
  onChange: (cover: Cover | null) => void;
}) {
  return (
    <CoverField
      name={name}
      subjects={subjectsOf(technologies)}
      width={640}
      height={320}
      value={value}
      onChange={onChange}
    />
  );
}

/** The licence of the code, by its SPDX identifier. */
export function LicenseField({ value, onChange, error }: FieldProps<string>) {
  const { t } = useI18n();
  return (
    <TextInput
      label={t('build.form.license')}
      description={t('build.form.license.hint')}
      isOptional
      value={value}
      htmlName="license"
      autoCapitalize="none"
      hasAutoCorrect={false}
      hasSpellCheck={false}
      onChange={onChange}
      {...errorStatus(error ? t(error) : undefined)}
    />
  );
}

/** The country the project is built from. */
export function CountryField({ value, onChange, error }: FieldProps<string | null>) {
  const { t, locale } = useI18n();
  return (
    <Selector
      label={t('build.form.country')}
      placeholder={t('build.filter.country.any')}
      hasClear
      hasSearch
      options={countryOptions(value ? [value] : [], locale)}
      value={value}
      onChange={onChange}
      {...errorStatus(error ? t(error) : undefined)}
    />
  );
}

/** The experience a need asks for. */
export type NeedLevel = NonNullable<NeedCreate['level']>;
/** The time a need takes each week. */
export type NeedTime = NonNullable<NeedCreate['time_commitment']>;
const needTimes = ['lt2', '2to5'] as const satisfies readonly NeedTime[];
const needLevels = ['beginner', 'intermediate', 'advanced'] as const satisfies readonly NeedLevel[];

/** The time and the level a need asks for, side by side: both are always sent together. */
export function NeedTerms({
  time,
  level,
  onTime,
  onLevel,
}: {
  time: NeedTime;
  level: NeedLevel;
  onTime: (time: NeedTime) => void;
  onLevel: (level: NeedLevel) => void;
}) {
  const { t } = useI18n();
  return (
    <div className="build-need-terms">
      <Selector
        label={t('project.need.time')}
        options={needTimes.map((value) => ({ value, label: t(timeKey(value)) }))}
        value={time}
        onChange={(picked) => {
          const next = needTimes.find((candidate) => candidate === picked);
          if (next) onTime(next);
        }}
      />
      <Selector
        label={t('project.need.level')}
        options={needLevels.map((value) => ({ value, label: t(levelKey(value)) }))}
        value={level}
        onChange={(picked) => {
          const next = needLevels.find((candidate) => candidate === picked);
          if (next) onLevel(next);
        }}
      />
    </div>
  );
}
