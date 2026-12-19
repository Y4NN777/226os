import { isSafePath } from './paths';

/** The file that is open on the page of a setup, kept in the URL so that it can be shared. */
export interface SetupSearch {
  /** The path of the file. Absent means the first one, empty means that the reader was closed. */
  file?: string;
}

/** Drops what cannot be the path of a file; whether the setup has it is for the page to say. */
export function validateSetupSearch(raw: Record<string, unknown>): SetupSearch {
  const { file } = raw;
  return typeof file === 'string' && (file === '' || isSafePath(file)) ? { file } : {};
}
