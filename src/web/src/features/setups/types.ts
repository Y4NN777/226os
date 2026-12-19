import type { components } from '../../api/schema';

/** What a setup can contain, in the order the interface counts it. */
export const pieceKinds = ['agents', 'skills', 'rules', 'hooks', 'mcp', 'commands'] as const;
/** One kind of piece. */
export type PieceKind = (typeof pieceKinds)[number];
/** How many pieces of each kind. Computed by the server; the browser only previews it. */
export type Pieces = Record<PieceKind, number>;
/** What a file of a setup is; `other` for one that no tool reads by its name. */
export type FileKind = PieceKind | 'other';
/** Where a setup comes from. */
export type SetupSource = 'github' | 'files' | 'text';

/** A setup as a list shows it. */
export type SetupSummary = components['schemas']['SetupSummary'];

/** One file of a setup. `content` is text written by a member: shown as it is, never as HTML. */
export type SetupFile = components['schemas']['SetupFile'];

/** A whole setup. `lesson` is « Ce qui a cassé ». */
export type Setup = components['schemas']['Setup'];

/** What a member publishes. Pieces and kinds are never sent: the server counts them itself. */
export type SetupCreate = components['schemas']['SetupCreate'];

/** What its author changes in a setup. Null removes a field; files and text replace every stored file. */
export type SetupUpdate = components['schemas']['SetupUpdate'];

/** The filters of the list. `repository` is « owner/name ». */
export interface SetupFilters {
  author?: string;
  repository?: string;
  limit?: number;
}
