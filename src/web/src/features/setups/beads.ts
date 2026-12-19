import type { FileKind } from './types';

/** The colour of each kind, in the thumbnail and beside the files. The word or the count always goes with it. */
export const beadColors: Record<FileKind, string> = {
  agents: '#b8e04a',
  skills: '#ecdfc2',
  rules: '#e39a4c',
  hooks: '#d987b8',
  mcp: '#7fb3e6',
  commands: '#8fd0c4',
  other: '#a9ad9c',
};
