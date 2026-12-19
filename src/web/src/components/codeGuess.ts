/** Recognises pasted code, carefully: a wrong guess on prose is worse than a missed one. */

const LANGUAGES: readonly (readonly [language: string, pattern: RegExp])[] = [
  ['python', /^\s*(?:def \w+\(|class \w+.*:$|from \w[\w.]* import |Traceback \()/m],
  ['go', /^\s*(?:func (?:\(.*\) )?\w+\(|package \w+$)|\w :?= .*\bmake\(/m],
  ['sql', /^\s*(?:SELECT|INSERT INTO|UPDATE|DELETE FROM|CREATE TABLE|ALTER TABLE)\b/m],
  ['json', /^\s*[{[]\s*(?:"[^"]+"\s*:|[{[])/],
  ['bash', /^\s*(?:curl|npm|pnpm|docker|git|sudo|export) \S/m],
  ['typescript', /^\s*(?:const|let|import|export|async function|function) .*[;{(=]|=> *[{(]/m],
];

/** The fence name of a snippet, or an empty string when nothing is clear. */
export function guessLanguage(code: string): string {
  return LANGUAGES.find(([, pattern]) => pattern.test(code))?.[0] ?? '';
}

const STACK_TRACE = /^\s+at .+:\d+(?::\d+)?\)?$|^Traceback \(/m;
/** A line of prose never ends like this. */
const CODE_LINE = /[{};]\s*$|^\s*[})\]]+[;,]?\s*$|^\s*(?:def|class) .*:\s*$/;

/**
 * Whether a pasted multi-line text is probably code or a stack trace, so the editor can offer to
 * fence it. A guess: false when it is one line or already fenced.
 */
export function looksLikeCode(text: string): boolean {
  if (!text.trim().includes('\n') || text.includes('```')) return false;
  if (STACK_TRACE.test(text)) return true;
  const lines = text.split('\n').filter((line) => line.trim());
  const codeLines = lines.filter((line) => CODE_LINE.test(line) && !/\s;\s*$/.test(line));
  return codeLines.length > 0 && guessLanguage(text) !== '';
}

/** Whether `caret` sits inside a fenced block that is still open. */
export function isInsideFence(text: string, caret: number): boolean {
  return (text.slice(0, caret).match(/^```/gm)?.length ?? 0) % 2 === 1;
}
