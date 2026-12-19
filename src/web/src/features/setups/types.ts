import type { components } from '../../api/schema';
import type { TradeId } from '../home/trades';

/*
 * The wire types of the setups API, written by hand until the generated schema has them. Then each one becomes a
 * `components['schemas'][...]`, `SetupPaths` goes away, and only this file and `api.ts` change.
 */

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
export interface SetupSummary {
  id: string;
  title: string;
  summary: string;
  author: components['schemas']['AuthorRef'];
  professions: TradeId[];
  tools: string[];
  pieces: Pieces;
  source: SetupSource;
  github_url: string | null;
  created_at: string;
}

/** One file of a setup. `content` is text written by a member: shown as it is, never as HTML. */
export interface SetupFile {
  path: string;
  kind: FileKind;
  content: string;
}

/** A whole setup. `lesson` is « Ce qui a cassé ». */
export interface Setup extends SetupSummary {
  steps: string[];
  lesson: string | null;
  files: SetupFile[];
  file_count: number;
}

/** What a member publishes. Pieces and kinds are never sent: the server counts them itself. */
export interface SetupCreate {
  title: string;
  summary: string;
  professions: TradeId[];
  tools: string[];
  steps?: string[];
  lesson?: string;
  source: SetupSource;
  github_url?: string;
  files?: { path: string; content: string }[];
  text?: string;
}

/** The filters of the list. `repository` is « owner/name ». */
export interface SetupFilters {
  author?: string;
  repository?: string;
  limit?: number;
}

type Json<T> = { content: { 'application/json': T } };
type Problem = { content: { 'application/problem+json': components['schemas']['Problem'] } };
type Operation<Success> = { responses: Success & { default: Problem } };

/** The paths of the API in the shape that openapi-fetch reads. */
export interface SetupPaths {
  '/setups': {
    get: Operation<{ 200: Json<{ items: SetupSummary[]; next_cursor: string | null }> }> & {
      parameters: { query?: SetupFilters & { cursor?: string } };
    };
    post: Operation<{ 201: Json<Setup> }> & {
      parameters: { header: { 'Idempotency-Key': string } };
      requestBody: Json<SetupCreate>;
    };
  };
  '/setups/{setupId}': {
    get: Operation<{ 200: Json<Setup> }> & { parameters: { path: { setupId: string } } };
    delete: Operation<{ 204: { content?: never } }> & {
      parameters: { path: { setupId: string } };
    };
  };
  '/setups/{setupId}/reports': {
    post: Operation<{ 204: { content?: never } }> & {
      parameters: { path: { setupId: string } };
      requestBody: Json<components['schemas']['ContentReportCreate']>;
    };
  };
}
