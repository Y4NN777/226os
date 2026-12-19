import { crc32, deflateRawSync } from 'node:zlib';

/** One entry of a test zip; the optional fields forge what an honest tool never writes. */
export interface ZipEntry {
  name: string;
  data: string | Uint8Array;
  /** 8 (deflate) by default, 0 for a stored entry. */
  method?: number;
  flags?: number;
  /** The unpacked size written in the headers, when it lies. */
  declaredSize?: number;
  /** The Unix mode, for a symbolic link. */
  mode?: number;
  /** The position of the data written in the table, when it lies. */
  offset?: number;
}

/** The bytes of a real zip, built by hand so that a test can also build a hostile one. */
export function makeZip(
  entries: readonly ZipEntry[],
  end: { count?: number; offset?: number; comment?: string } = {},
): Uint8Array<ArrayBuffer> {
  const parts: Buffer[] = [];
  const table: Buffer[] = [];
  let position = 0;
  for (const entry of entries) {
    const data = Buffer.from(entry.data);
    const method = entry.method ?? 8;
    const packed = method === 8 ? deflateRawSync(data) : data;
    const name = Buffer.from(entry.name);
    const size = entry.declaredSize ?? data.length;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(entry.flags ?? 0, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(crc32(data), 14);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(size, 22);
    local.writeUInt16LE(name.length, 26);
    const row = Buffer.alloc(46);
    row.writeUInt32LE(0x02014b50, 0);
    row.writeUInt16LE(entry.flags ?? 0, 8);
    row.writeUInt16LE(method, 10);
    row.writeUInt32LE(crc32(data), 16);
    row.writeUInt32LE(packed.length, 20);
    row.writeUInt32LE(size, 24);
    row.writeUInt16LE(name.length, 28);
    row.writeUInt32LE(((entry.mode ?? 0) << 16) >>> 0, 38);
    row.writeUInt32LE(entry.offset ?? position, 42);
    parts.push(local, name, packed);
    table.push(row, name);
    position += local.length + name.length + packed.length;
  }
  const directory = Buffer.concat(table);
  const comment = Buffer.from(end.comment ?? '');
  const tail = Buffer.alloc(22);
  tail.writeUInt32LE(0x06054b50, 0);
  tail.writeUInt16LE(end.count ?? entries.length, 8);
  tail.writeUInt16LE(end.count ?? entries.length, 10);
  tail.writeUInt32LE(directory.length, 12);
  tail.writeUInt32LE(end.offset ?? position, 16);
  tail.writeUInt16LE(comment.length, 20);
  return new Uint8Array(Buffer.concat([...parts, directory, tail, comment]));
}
