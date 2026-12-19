import type { SetupFile } from './types';
import { writeZip } from './writeZip';

/** Hands a file made in this page to the browser. The type names no program, so nothing opens it by itself. */
function save(content: BlobPart, name: string) {
  const url = URL.createObjectURL(new Blob([content], { type: 'application/octet-stream' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  // The browser reads the address after the click: it is given back a little later.
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 10_000);
}

/** Saves one file under its own name, without its folders. */
export function saveFile({ path, content }: SetupFile) {
  save(content, path.slice(path.lastIndexOf('/') + 1));
}

/** The title as a file name: plain letters, digits and dashes. */
function zipName(title: string): string {
  const name = title
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 60)
    .replace(/^-+|-+$/g, '');
  return `${name || 'setup'}.zip`;
}

/** Saves every file in one zip, and gives how many were left out for their path. */
export function saveAll(title: string, files: readonly SetupFile[]): number {
  const { bytes, left } = writeZip(files);
  save(bytes, zipName(title));
  return left.length;
}
