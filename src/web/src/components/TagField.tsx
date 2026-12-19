import { Tokenizer } from '@astryxdesign/core/Tokenizer';
import type { SearchableItem, SearchSource } from '@astryxdesign/core/Typeahead';
import { useMemo, useRef } from 'react';

/** A suggestion: what is stored, and what a person reads. */
export interface TagOption {
  value: string;
  label: string;
}

/** Lowercase without accents, so « securite » finds « Sécurité ». */
export function fold(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
}

/** What a person typed, written as the API accepts a tag (`tags_slug_ck`). */
export function toSlug(value: string): string {
  return fold(value)
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9.+#-]/g, '')
    .replace(/^[^a-z0-9]+/, '')
    .slice(0, 32);
}

/** Exact matches first, then those that start with the query, then the rest. */
function rank(options: readonly TagOption[], query: string): TagOption[] {
  const q = fold(query);
  const score = ({ value, label }: TagOption) => {
    const keys = [fold(value), fold(label)];
    if (keys.includes(q)) return 0;
    if (keys.some((key) => key.startsWith(q))) return 1;
    return keys.some((key) => key.includes(q)) ? 2 : 3;
  };
  return options
    .map((option) => ({ option, score: score(option) }))
    .filter((entry) => entry.score < 3)
    .sort((a, b) => a.score - b.score)
    .map((entry) => entry.option);
}

/** Empties the Tokenizer's own input: it has no prop for its query. */
function clearInput(input: HTMLInputElement) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, '');
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

/**
 * Several short values with suggestions: tags, skills, languages. A comma, a pasted list or leaving
 * the field keeps what was typed, so nothing is lost on submit. `isClosed` accepts the options only.
 */
export function TagField({
  label,
  isLabelHidden = false,
  description,
  placeholder,
  options,
  value,
  max,
  isClosed = false,
  isOptional = false,
  normalize = (raw) => raw.trim(),
  status,
  onChange,
  onBlur,
}: {
  label: string;
  isLabelHidden?: boolean;
  description?: string;
  placeholder?: string;
  options: readonly TagOption[];
  value: readonly string[];
  max: number;
  isClosed?: boolean;
  isOptional?: boolean;
  normalize?: (raw: string) => string;
  status?: { type: 'error'; message: string };
  onChange: (next: string[]) => void;
  onBlur?: () => void;
}) {
  const query = useRef('');
  const source = useMemo<SearchSource>(() => {
    const items = (list: readonly TagOption[]): SearchableItem[] =>
      list.map((option) => ({ id: option.value, label: option.label }));
    return {
      search: (text) => items(rank(options, text)),
      bootstrap: () => items(options),
    };
  }, [options]);

  const labelOf = (item: string) => options.find((option) => option.value === item)?.label ?? item;

  /** Adds each part of `text` that is new and allowed; says whether anything was added. */
  const commit = (text: string): boolean => {
    const next = [...value];
    for (const part of text.split(/[,;\n]/)) {
      const key = fold(part);
      if (!key) continue;
      const known = options.find((option) =>
        [fold(option.value), fold(option.label)].includes(key),
      );
      const item = known?.value ?? (isClosed ? '' : normalize(part));
      if (item && !next.includes(item) && next.length < max) next.push(item);
    }
    if (next.length === value.length) return false;
    onChange(next);
    return true;
  };

  return (
    <div
      className="ui-tag-field"
      onKeyDownCapture={(event) => {
        if (event.key !== ',' || !(event.target instanceof HTMLInputElement)) return;
        event.preventDefault();
        commit(query.current);
        clearInput(event.target);
      }}
      onPasteCapture={(event) => {
        const text = event.clipboardData.getData('text');
        if (!/[,;\n]/.test(text)) return;
        event.preventDefault();
        commit(text);
      }}
      onBlurCapture={(event) => {
        if (event.currentTarget.contains(event.relatedTarget)) return;
        if (event.target instanceof HTMLInputElement && query.current) {
          commit(query.current);
          clearInput(event.target);
        }
      }}
    >
      <Tokenizer
        label={label}
        presentation="popover"
        searchSource={source}
        value={value.map((item) => ({ id: item, label: labelOf(item) }))}
        maxEntries={max}
        hasEntriesOnFocus
        hasCreate={!isClosed}
        debounceMs={0}
        width="100%"
        isOptional={isOptional}
        isLabelHidden={isLabelHidden}
        {...(description ? { description } : {})}
        {...(placeholder ? { placeholder } : {})}
        {...(status ? { status } : {})}
        {...(onBlur ? { onBlur } : {})}
        onChangeQuery={(next) => {
          query.current = next;
        }}
        onChange={(items, change) => {
          if (change.type === 'create') commit(change.item.label);
          else onChange(items.map((item) => item.id));
        }}
      />
    </div>
  );
}
