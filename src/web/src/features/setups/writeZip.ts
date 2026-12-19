import { isSafePath } from './paths';
import type { SetupFile } from './types';

/** The checksum table of CRC-32, as zip wants it (PKWARE APPNOTE 4.4.7). */
const table = Uint32Array.from({ length: 256 }, (_, n) => {
  let value = n;
  for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value;
});

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (table[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** The names are in UTF-8 (general purpose bit 11). */
const UTF8 = 0x0800;
/** The first day a zip can tell: the files of a setup have no date of their own. */
const FIRST_DAY = 0x0021;

/**
 * A zip of these files, stored without compression: a setup is 2 MB at most. The paths come from the server, which already
 * checked them, and are checked again here because unpacking writes them on a disk. `left` names those left out.
 */
export function writeZip(files: readonly SetupFile[]): {
  bytes: Uint8Array<ArrayBuffer>;
  left: string[];
} {
  const encoder = new TextEncoder();
  const left: string[] = [];
  const seen = new Set<string>();
  const entries: { name: Uint8Array; data: Uint8Array }[] = [];
  for (const { path, content } of files) {
    if (!isSafePath(path) || seen.has(path)) {
      left.push(path);
      continue;
    }
    seen.add(path);
    entries.push({ name: encoder.encode(path), data: encoder.encode(content) });
  }

  const total = entries.reduce(
    (sum, { name, data }) => sum + 76 + 2 * name.length + data.length,
    22,
  );
  const bytes = new Uint8Array(total);
  const view = new DataView(bytes.buffer);
  const rowsAt = entries.reduce((sum, { name, data }) => sum + 30 + name.length + data.length, 0);
  let at = 0;
  let row = rowsAt;
  /** The fields that a file header and its row in the table share, from « version needed » on. */
  const common = (from: number, name: Uint8Array, data: Uint8Array, crc: number) => {
    view.setUint16(from, 20, true);
    view.setUint16(from + 2, UTF8, true);
    view.setUint16(from + 8, FIRST_DAY, true);
    view.setUint32(from + 10, crc, true);
    view.setUint32(from + 14, data.length, true);
    view.setUint32(from + 18, data.length, true);
    view.setUint16(from + 22, name.length, true);
  };
  for (const { name, data } of entries) {
    const crc = crc32(data);
    view.setUint32(row, 0x02014b50, true);
    view.setUint16(row + 4, 20, true);
    common(row + 6, name, data, crc);
    view.setUint32(row + 42, at, true);
    bytes.set(name, row + 46);
    row += 46 + name.length;

    view.setUint32(at, 0x04034b50, true);
    common(at + 4, name, data, crc);
    bytes.set(name, at + 30);
    bytes.set(data, at + 30 + name.length);
    at += 30 + name.length + data.length;
  }
  view.setUint32(row, 0x06054b50, true);
  view.setUint16(row + 8, entries.length, true);
  view.setUint16(row + 10, entries.length, true);
  view.setUint32(row + 12, row - rowsAt, true);
  view.setUint32(row + 16, rowsAt, true);
  return { bytes, left };
}
