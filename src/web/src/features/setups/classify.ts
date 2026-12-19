import { pieceKinds, type FileKind, type Pieces } from './types';

/** The first pattern that matches gives the kind. The server classifies again with the same rules and has the last word. */
const rules: readonly (readonly [kind: FileKind, path: RegExp])[] = [
  ['skills', /(^|\/)SKILL\.md$/i],
  ['agents', /(^|\/)agents\/[^/]+\.(md|toml|ya?ml)$/i],
  ['hooks', /(^|\/)hooks?\/[^/]+$/i],
  ['commands', /(^|\/)commands\/.+\.md$/i],
  ['mcp', /(^|\/)\.?mcp\.json$/i],
  ['rules', /(^|\/)(AGENTS|CLAUDE|GEMINI)\.md$|(^|\/)\.cursorrules$|\.mdc$|(^|\/)rules\/.+\.md$/i],
];

/** What a file is, from its path alone. */
export function kindOf(path: string): FileKind {
  return rules.find(([, pattern]) => pattern.test(path))?.[0] ?? 'other';
}

/** How many files of each kind; `other` is not counted. */
export function countPieces(kinds: readonly FileKind[]): Pieces {
  const count = (kind: FileKind) => kinds.filter((each) => each === kind).length;
  return Object.fromEntries(pieceKinds.map((kind) => [kind, count(kind)])) as Pieces;
}
