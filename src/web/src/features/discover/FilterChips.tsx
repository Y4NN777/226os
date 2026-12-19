import type { ReactNode } from 'react';
import './filterChips.css';

/** One choice of `FilterChips`. */
export interface FilterChip<T extends string> {
  value: T;
  label: string;
  /** Written after the label: a count, only when it is true. */
  aside?: ReactNode;
}

/**
 * One choice among a few, as plain chips (mockup `.chips > .chip`): toggle buttons in a named group. On a phone the
 * line scrolls sideways inside its own box instead of pushing the page.
 */
export function FilterChips<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  /** Accessible name of the group. */
  label: string;
  options: readonly FilterChip<T>[];
  /** The pressed chip; null presses none. */
  value: T | null;
  onChange: (value: T) => void;
}) {
  return (
    <div className="filter-chips" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => {
            onChange(option.value);
          }}
        >
          {option.label}
          {option.aside === undefined ? null : <span>{option.aside}</span>}
        </button>
      ))}
    </div>
  );
}
