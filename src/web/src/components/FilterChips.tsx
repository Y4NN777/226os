import './reading.css';

/** One choice; `value` is what the page stores, undefined for « Tout ». */
export interface Chip<T extends string> {
  value: T | undefined;
  label: string;
}

/**
 * One choice among a few, as quiet pills: the chosen one has a soft fill and says so to
 * assistive technology. On a narrow screen the row scrolls on its own, never the page.
 */
export function FilterChips<T extends string>({
  label,
  chips,
  value,
  onChange,
}: {
  label: string;
  chips: readonly Chip<T>[];
  value: T | undefined;
  onChange: (value: T | undefined) => void;
}) {
  return (
    <div className="read-chips" role="group" aria-label={label}>
      {chips.map((chip) => (
        <button
          key={chip.value ?? ''}
          type="button"
          className="read-chip"
          aria-pressed={chip.value === value}
          onClick={() => {
            onChange(chip.value);
          }}
        >
          {chip.label}
        </button>
      ))}
    </div>
  );
}
