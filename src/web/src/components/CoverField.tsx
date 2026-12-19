import { Button } from '@astryxdesign/core/Button';
import { useId, useRef, useState, type ReactNode } from 'react';
import { Weave, type Cover } from '../features/landing/weave';
import { useI18n } from '../i18n/I18nProvider';
import './coverField.css';
import { FAMILY_COLORS, type TopicFamily } from './tagOptions';

/** How many cloths are offered at a time. */
const OFFERED = 6;
/** The name that is woven while the title is still empty. */
const UNNAMED = 'Open Stack';
/** The last cloth of the contract. */
const LAST = 999;
const families = Object.keys(FAMILY_COLORS) as TopicFamily[];

/**
 * The cover of a content, chosen in the form that publishes or edits it. One button opens, in place, six cloths, the
 * colours and the way back to no choice; the preview follows at once. Null is no choice.
 */
export function CoverField({
  name,
  subjects,
  width,
  height,
  value,
  onChange,
  fallback,
}: {
  /** The title of the content, as it will be stored: it makes the cloth. */
  name: string;
  subjects: readonly TopicFamily[];
  /** The size the cloth is woven at where the content is shown: another size gives other strips. */
  width: number;
  height: number;
  value: Cover | null;
  onChange: (cover: Cover | null) => void;
  /** What the content shows without a choice, when that is not its own cloth. */
  fallback?: ReactNode;
}) {
  const { t } = useI18n();
  const id = useId();
  const toggle = useRef<HTMLButtonElement>(null);
  const firstCloth = useRef<HTMLButtonElement>(null);
  const [isOpen, setOpen] = useState(false);
  const [first, setFirst] = useState(0);

  const weave = (cover: Cover | null) => (
    <Weave
      name={name.trim() || UNNAMED}
      subjects={subjects}
      cover={cover}
      width={width}
      height={height}
    />
  );
  const ownCloth = fallback === undefined ? 0 : undefined;

  return (
    <div className="cover-field" role="group" aria-labelledby={`${id}-label`}>
      <span className="cover-label" id={`${id}-label`}>
        {t('cover.label')}
      </span>
      <div className="cover-now">
        <div className="cover-preview" aria-hidden="true">
          {value === null && fallback !== undefined ? fallback : weave(value)}
        </div>
        <Button
          ref={toggle}
          label={t(isOpen ? 'cover.done' : 'cover.change')}
          aria-expanded={isOpen}
          aria-controls={`${id}-choices`}
          onClick={() => {
            const variant = value?.variant ?? 0;
            if (!isOpen) setFirst(Math.min(variant - (variant % OFFERED), LAST + 1 - OFFERED));
            setOpen(!isOpen);
          }}
        />
      </div>
      <div className="cover-choices" id={`${id}-choices`} hidden={!isOpen}>
        {isOpen ? (
          <>
            <div className="cover-cloths">
              {Array.from({ length: OFFERED }, (_, index) => {
                const variant = first + index;
                return (
                  <button
                    key={index}
                    ref={index === 0 ? firstCloth : undefined}
                    type="button"
                    aria-label={t('cover.cloth', { n: variant + 1 })}
                    aria-pressed={(value ? value.variant : ownCloth) === variant}
                    onClick={() => {
                      onChange({ ...value, variant });
                    }}
                  >
                    {weave({ ...value, variant })}
                  </button>
                );
              })}
            </div>
            <div className="cover-colors" role="group" aria-label={t('cover.color')}>
              {families.map((family) => (
                <button
                  key={family}
                  type="button"
                  style={{ ['--topic' as string]: FAMILY_COLORS[family] }}
                  aria-label={t(`cover.family.${family}`)}
                  title={t(`cover.family.${family}`)}
                  aria-pressed={value?.family === family}
                  onClick={() => {
                    const variant = value?.variant ?? 0;
                    onChange(value?.family === family ? { variant } : { variant, family });
                  }}
                />
              ))}
            </div>
            <div className="cover-actions">
              <Button
                variant="ghost"
                label={t('cover.more')}
                onClick={() => {
                  const next = first + OFFERED;
                  setFirst(first + OFFERED > LAST ? 0 : Math.min(next, LAST + 1 - OFFERED));
                  firstCloth.current?.focus();
                }}
              />
              {value ? (
                <Button
                  variant="ghost"
                  label={t('cover.default')}
                  onClick={() => {
                    setFirst(0);
                    onChange(null);
                    toggle.current?.focus();
                  }}
                />
              ) : null}
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
