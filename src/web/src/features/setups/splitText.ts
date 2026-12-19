/** A text longer than twice this is drawn in parts of about this many characters. */
const PART = 4_000;
/** What a block of code adds to the length of its part: its frame and buttons cost more than its text. */
const FENCE_COST = 300;

/** A title, always a good place to cut; then, when there is none for a while, a paragraph or an item of a list. */
const TITLE = /^#{1,6}\s/;
const PARAGRAPH = /^(?![*_]\s)[\p{L}*_`[]/u;
const ITEM = /^(?:[-*+]|\d{1,9}[.)])\s/;
/** The address of a link written « [text][name] », which can be anywhere in the text (CommonMark 4.7). */
const DEFINITION = /^ {0,3}\[[^\]]+\]:\s*\S/;

/**
 * Cuts a long Markdown text so that its parts can be drawn one after the other. Every cut is where a block or an item
 * starts, never inside a table, an item or a block of code (CommonMark 4.5 for the fences), and each part gets the
 * addresses of the links of the whole text.
 */
export function splitMarkdown(text: string, size = PART): string[] {
  if (text.length <= size * 2) return [text];
  const parts: string[] = [];
  const definitions: string[] = [];
  let part: string[] = [];
  let length = 0;
  let fence = '';
  let wasBlank = true;
  for (const line of text.split('\n')) {
    const isStart =
      (length >= size && wasBlank && TITLE.test(line)) ||
      (length >= size * 2 && (ITEM.test(line) || (wasBlank && PARAGRAPH.test(line))));
    if (isStart && !fence) {
      parts.push(part.join('\n'));
      part = [];
      length = 0;
    }
    part.push(line);
    length += line.length + 1;
    wasBlank = line.trim() === '';
    const mark = /^\s*(?:[-*+>]\s+)*(`{3,}|~{3,})(.*)$/.exec(line);
    if (!mark?.[1]) {
      if (!fence && DEFINITION.test(line)) definitions.push(line);
    } else if (!fence) {
      fence = mark[1];
      length += FENCE_COST;
    } else if (mark[1].startsWith(fence) && !mark[2]?.trim()) fence = '';
  }
  parts.push(part.join('\n'));
  const known = definitions.join('\n');
  return known && known.length <= size ? parts.map((each) => `${each}\n\n${known}`) : parts;
}

/** Cuts a plain text every `count` lines; each part keeps its last line end. */
export function splitLines(text: string, count = 200): string[] {
  const lines = text.split('\n');
  const parts: string[] = [];
  for (let at = 0; at < lines.length; at += count) {
    const isLast = at + count >= lines.length;
    parts.push(lines.slice(at, at + count).join('\n') + (isLast ? '' : '\n'));
  }
  return parts;
}
