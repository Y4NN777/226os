import { kindOf } from './classify';
import { looksSecret } from './secret';
import type { SetupFile } from './types';
import { ImportError, readZip, type ImportEntry } from './zip';

/** The limits of the API, in files, bytes and characters. Two more protect the browser: the zip and what is unpacked. */
export const importLimits = {
  files: 300,
  fileBytes: 200_000,
  totalBytes: 2_000_000,
  pathLength: 240,
  zipBytes: 20_000_000,
  /** Everything unpacked or read, kept or not: many small bombs stop here. */
  readBytes: 20_000_000,
} as const;

/** Why one file stays out. `refused` is the only one that comes from the server. */
export type SetAsideReason =
  | 'private'
  | 'notText'
  | 'tooBig'
  | 'tooMany'
  | 'total'
  | 'secret'
  | 'unreadable'
  | 'empty'
  | 'path'
  | 'refused';

/** A file that stays out, with the reason and never what was found in it. */
export interface SetAside {
  path: string;
  reason: SetAsideReason;
}

/** What an import would publish and what it leaves out. `kept` is empty when everything is refused. */
export interface ImportResult {
  kept: SetupFile[];
  setAside: SetAside[];
}

/** Folders that tools fill by themselves: not even listed, there can be thousands of files. */
const SILENT = /(^|\/)(node_modules|\.git)\//i;
const PRIVATE =
  /(^|\/)(dist|build|__pycache__|__MACOSX)\/|(^|\/)(\.env[^/]*|\.DS_Store|id_(rsa|ed25519)[^/]*|credentials[^/]*)$|\.(pem|key|p12|pfx|kdbx)$/i;
const TEXT =
  /(\.(md|mdc|txt|json|jsonc|toml|ya?ml|sh|py|js|mjs|ts|go|rs|rb)|(^|\/)(\.cursorrules|LICENSE|Makefile))$/i;

/**
 * A relative path the server accepts: no empty, « . » or « .. » part, no control character, and none that reorders the
 * text (bidirectional controls), which can make a name read as another.
 */
function isCleanPath(path: string): boolean {
  return (
    path.length <= importLimits.pathLength &&
    !/[\p{Cc}\\\uFFFD\u202A-\u202E\u2066-\u2069]/u.test(path) &&
    path.split('/').every((part) => part !== '' && part !== '.' && part !== '..')
  );
}

/** Strict UTF-8 without NUL nor the sign of a lost character, or null: the server takes neither for text. */
function decode(bytes: Uint8Array): string | null {
  if (bytes.includes(0)) return null;
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return text.includes('\uFFFD') ? null : text;
  } catch {
    return null;
  }
}

function fromFile(file: File): ImportEntry {
  return {
    path: file.webkitRelativePath || file.name,
    size: file.size,
    isLink: false,
    read: async (max) => (file.size > max ? null : new Uint8Array(await file.arrayBuffer())),
  };
}

/** The reason to leave an entry out that its name and declared size already give. */
function refusedByName({ path, size, isLink }: ImportEntry): SetAsideReason | undefined {
  if (PRIVATE.test(path)) return 'private';
  if (isLink || !isCleanPath(path)) return 'path';
  if (!TEXT.test(path)) return 'notText';
  return size > importLimits.fileBytes ? 'tooBig' : undefined;
}

/**
 * Removes the folder that everything is in, unless its name is what tells the pieces apart: « agents/qa.md » is an
 * agent, « qa.md » alone is nothing.
 */
function withoutTopFolder({ kept, setAside }: ImportResult): ImportResult {
  const top = kept[0]?.path.split('/')[0] ?? setAside[0]?.path.split('/')[0];
  const all = [...kept, ...setAside];
  if (!top || !all.every(({ path }) => path.startsWith(`${top}/`))) return { kept, setAside };
  const cut = (path: string) => path.slice(top.length + 1);
  if (kept.some(({ path, kind }) => kindOf(cut(path)) !== kind)) return { kept, setAside };
  return {
    kept: kept.map((file) => ({ ...file, path: cut(file.path) })),
    setAside: setAside.map((file) => ({ ...file, path: cut(file.path) })),
  };
}

/**
 * Reads what the member chose, one zip or the files of a folder, without sending anything. Keeps the text files the API
 * accepts and says why each other one stays out. Throws an `ImportError` when the whole import is refused.
 */
export async function readImport(files: readonly File[]): Promise<ImportResult> {
  const [first] = files;
  let entries: ImportEntry[];
  if (files.length === 1 && first && /\.zip$/i.test(first.name)) {
    if (first.size > importLimits.zipBytes) throw new ImportError('tooBig');
    entries = readZip(new Uint8Array(await first.arrayBuffer()));
  } else {
    entries = files.map(fromFile);
  }
  // The pieces pass first, so that a limit leaves out notes before it leaves out a skill.
  const isOther = (entry: ImportEntry) => Number(kindOf(entry.path) === 'other');
  const ordered = entries
    .filter(({ path }) => !SILENT.test(path))
    .sort((a, b) => isOther(a) - isOther(b));

  const kept: SetupFile[] = [];
  const setAside: SetAside[] = [];
  const seen = new Set<string>();
  let keptBytes = 0;
  let readBytes = 0;
  for (const entry of ordered) {
    const { path } = entry;
    const leaveOut = (reason: SetAsideReason) => {
      setAside.push({ path, reason });
    };
    const refused = refusedByName(entry);
    if (refused) {
      leaveOut(refused);
      continue;
    }
    if (seen.has(path)) {
      leaveOut('path');
      continue;
    }
    seen.add(path);
    if (kept.length >= importLimits.files) {
      leaveOut('tooMany');
      continue;
    }
    let bytes: Uint8Array | null;
    try {
      bytes = await entry.read(importLimits.fileBytes);
    } catch {
      leaveOut('unreadable');
      continue;
    }
    readBytes += bytes?.length ?? importLimits.fileBytes;
    if (readBytes > importLimits.readBytes) throw new ImportError('tooBig');
    if (bytes === null) {
      leaveOut('tooBig');
      continue;
    }
    const content = decode(bytes);
    if (content === null) leaveOut('unreadable');
    else if (content.trim() === '') leaveOut('empty');
    else if (looksSecret(content) || looksSecret(path)) leaveOut('secret');
    else if (keptBytes + bytes.length > importLimits.totalBytes) leaveOut('total');
    else {
      keptBytes += bytes.length;
      kept.push({ path, kind: kindOf(path), content });
    }
  }
  return withoutTopFolder({ kept, setAside });
}
