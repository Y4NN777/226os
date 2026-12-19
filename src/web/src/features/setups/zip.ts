/** Why a whole import is refused. `locked` is a zip with a password, `unsafe` one whose paths leave their folder. */
export type ImportErrorCode = 'unreadable' | 'locked' | 'unsafe' | 'tooBig';

/** The refusal of a whole import; the page says it from `code`. */
export class ImportError extends Error {
  readonly code: ImportErrorCode;
  constructor(code: ImportErrorCode) {
    super(code);
    this.name = 'ImportError';
    this.code = code;
  }
}

/** A file not read yet, from a folder or a zip. `read` stops and returns null past `max` bytes. */
export interface ImportEntry {
  path: string;
  size: number;
  isLink: boolean;
  read: (max: number) => Promise<Uint8Array | null>;
}

const END = 0x06054b50;
const ROW = 0x02014b50;
const LOCAL = 0x04034b50;
/** The end record is 22 bytes, followed by a comment of at most 65 535. */
const END_SIZE = 22;
const MAX_COMMENT = 0xffff;

/** Absolute, with a drive letter, or going up: such a path has no honest reason to be in a zip. */
const ESCAPES = /^\/|^[a-z]:|(^|\/)\.\.(\/|$)/i;

/** Reads a deflated or stored block, and gives up as soon as more than `max` bytes come out. */
async function unpack(packed: Uint8Array, method: number, max: number): Promise<Uint8Array | null> {
  if (method === 0) return packed.length > max ? null : packed;
  if (method !== 8) throw new ImportError('unreadable');
  const source = new ReadableStream<BufferSource>({
    start(controller) {
      controller.enqueue(packed as Uint8Array<ArrayBuffer>);
      controller.close();
    },
  });
  const reader = source.pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const result = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    result.set(chunk, at);
    at += chunk.length;
  }
  return result;
}

/**
 * The files of a zip, from its central table (PKWARE APPNOTE 4.3.12); nothing is unpacked yet. The zip is hostile until
 * shown otherwise: every position is checked against its length, and the declared sizes are only hints. Zip64, split
 * archives and passwords are refused, and one path that leaves the folder refuses the whole zip.
 */
export function readZip(bytes: Uint8Array): ImportEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const end = findEnd(view);
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  if (count === 0xffff || at === 0xffffffff || view.getUint16(end + 8, true) !== count) {
    throw new ImportError('unreadable');
  }
  const decoder = new TextDecoder();
  const entries: ImportEntry[] = [];
  for (let i = 0; i < count; i += 1) {
    if (at + 46 > end || view.getUint32(at, true) !== ROW) throw new ImportError('unreadable');
    const flags = view.getUint16(at + 8, true);
    const method = view.getUint16(at + 10, true);
    const packedSize = view.getUint32(at + 20, true);
    const size = view.getUint32(at + 24, true);
    const nameLength = view.getUint16(at + 28, true);
    const mode = view.getUint32(at + 38, true) >>> 16;
    const start = view.getUint32(at + 42, true);
    const next =
      at + 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    if (next > end || [packedSize, size, start].includes(0xffffffff)) {
      throw new ImportError('unreadable');
    }
    // Some Windows tools write « \ » between the folders.
    const path = decoder
      .decode(bytes.subarray(at + 46, at + 46 + nameLength))
      .replaceAll('\\', '/');
    at = next;
    if (ESCAPES.test(path)) throw new ImportError('unsafe');
    if (flags & 1) throw new ImportError('locked');
    if (path.endsWith('/')) continue;
    entries.push({
      path,
      size,
      isLink: (mode & 0o170000) === 0o120000,
      read: (max) => {
        if (start + 30 > bytes.length || view.getUint32(start, true) !== LOCAL) {
          return Promise.reject(new ImportError('unreadable'));
        }
        // The local header has its own name and extra lengths: the ones of the table can differ.
        const from =
          start + 30 + view.getUint16(start + 26, true) + view.getUint16(start + 28, true);
        if (from + packedSize > bytes.length) return Promise.reject(new ImportError('unreadable'));
        return unpack(bytes.subarray(from, from + packedSize), method, max);
      },
    });
  }
  return entries;
}

/** The position of the end record, searched from the end only as far as a comment can push it. */
function findEnd(view: DataView): number {
  const lowest = Math.max(0, view.byteLength - END_SIZE - MAX_COMMENT);
  for (let at = view.byteLength - END_SIZE; at >= lowest; at -= 1) {
    if (view.getUint32(at, true) === END) return at;
  }
  throw new ImportError('unreadable');
}
