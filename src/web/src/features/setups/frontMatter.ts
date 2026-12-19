/** What a tool reads before the text of a skill or an agent, and the text itself. */
export interface FrontMatter {
  name?: string;
  description?: string;
  model?: string;
  tools?: string;
  /** The other keys, by name only: the reader says that they exist, the plain text shows them. */
  others: string[];
  body: string;
}

const fields: Readonly<Record<string, 'name' | 'description' | 'model' | 'tools'>> = {
  name: 'name',
  description: 'description',
  model: 'model',
  tools: 'tools',
  'allowed-tools': 'tools',
};

const unquoted = (value: string) => value.trim().replace(/^(["'])(.*)\1$/s, '$2');

/** The value of a key: on its line, folded on the next ones, or a list. Null for a nested one, which is not read. */
function valueOf(first: string, next: readonly string[]): string | null {
  const lines = next.map((line) => line.trim()).filter(Boolean);
  if (/^[>|][+-]?\d?[+-]?$/.test(first)) return lines.join(first.startsWith('|') ? '\n' : ' ');
  if (first.startsWith('[') && first.endsWith(']')) {
    return first.slice(1, -1).split(',').map(unquoted).filter(Boolean).join(', ');
  }
  if (first) return unquoted([first, ...lines].join(' '));
  return lines.every((line) => line.startsWith('- '))
    ? lines.map((line) => unquoted(line.slice(2))).join(', ')
    : null;
}

/**
 * Reads the few simple forms of YAML that skills and agents use. Anything between the two rules that is not « key: value »
 * leaves the whole text as it is: a reader must never miss a part of what their agent would read.
 */
export function readFrontMatter(text: string): FrontMatter {
  const whole: FrontMatter = { others: [], body: text };
  const lines = text.split('\n');
  const isRule = (line: string | undefined) => line?.trimEnd() === '---';
  const end = isRule(lines[0]) ? lines.findIndex((line, i) => i > 0 && isRule(line)) : -1;
  if (end < 0) return whole;
  const keys: { key: string; first: string; next: string[] }[] = [];
  for (const raw of lines.slice(1, end)) {
    const line = raw.trimEnd();
    const key = /^([\w-]+):(?:\s+(.*))?$/.exec(line);
    if (key) keys.push({ key: key[1] ?? '', first: key[2]?.trim() ?? '', next: [] });
    else if (line === '' || /^(\s|- )/.test(line)) keys.at(-1)?.next.push(line);
    else return whole;
  }
  const read: FrontMatter = { others: [], body: lines.slice(end + 1).join('\n') };
  for (const { key, first, next } of keys) {
    const field = Object.hasOwn(fields, key) ? fields[key] : undefined;
    const value = field && read[field] === undefined ? valueOf(first, next) : null;
    if (field && value) read[field] = value;
    else read.others.push(key);
  }
  return read;
}
