import type { FileKind, SetupFile } from './types';

/** The groups of the tree, in the order they are drawn. */
const groupKinds = [
  'rules',
  'agents',
  'skills',
  'hooks',
  'commands',
  'mcp',
  'other',
] as const satisfies readonly FileKind[];

/** One line of the tree. */
export interface TreeEntry {
  file: SetupFile;
  /** A short name: the folder of a skill, an agent without its extension, else the name of the file. */
  name: string;
  /** Only when another line of the group has the same name. */
  folder?: string;
  /** The files of a skill that have no kind of their own. */
  attached: TreeEntry[];
}

/** The files of one kind. */
export interface TreeGroup {
  kind: FileKind;
  entries: TreeEntry[];
}

/** The folder of a path, empty at the root. */
const folderOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf('/')));
const lastPart = (path: string) => path.slice(path.lastIndexOf('/') + 1);

function nameOf({ path, kind }: SetupFile): string {
  if (kind === 'skills') return lastPart(folderOf(path)) || path;
  return kind === 'agents' ? lastPart(path).replace(/\.\w+$/, '') : lastPart(path);
}

/** Adds the folder to the lines whose name is not unique. */
function toEntries(files: readonly SetupFile[], attached?: Map<SetupFile, SetupFile[]>) {
  const seen = new Map<string, number>();
  for (const file of files) seen.set(nameOf(file), (seen.get(nameOf(file)) ?? 0) + 1);
  return files.map((file): TreeEntry => {
    const name = nameOf(file);
    const own = folderOf(file.path);
    const folder = file.kind === 'skills' ? folderOf(own) : own;
    return {
      file,
      name,
      ...((seen.get(name) ?? 0) > 1 && folder ? { folder } : {}),
      attached: toEntries(attached?.get(file) ?? []),
    };
  });
}

/** The closest skill whose folder holds this path. */
function skillAbove(path: string, skills: ReadonlyMap<string, SetupFile>): SetupFile | undefined {
  let folder = folderOf(path);
  for (;;) {
    const skill = skills.get(folder);
    if (skill || folder === '') return skill;
    folder = folderOf(folder);
  }
}

/**
 * The files of a setup by kind. The kinds come from the server, so that the counts are those of the page; a file without
 * a kind goes under the skill whose folder holds it.
 */
export function groupFiles(files: readonly SetupFile[]): TreeGroup[] {
  const skills = new Map(
    files.filter(({ kind }) => kind === 'skills').map((file) => [folderOf(file.path), file]),
  );
  const attached = new Map<SetupFile, SetupFile[]>();
  const byKind = new Map<FileKind, SetupFile[]>();
  for (const file of files) {
    const skill = file.kind === 'other' ? skillAbove(file.path, skills) : undefined;
    if (skill) attached.set(skill, [...(attached.get(skill) ?? []), file]);
    else byKind.set(file.kind, [...(byKind.get(file.kind) ?? []), file]);
  }
  return groupKinds.flatMap((kind) => {
    const own = byKind.get(kind);
    return own ? [{ kind, entries: toEntries(own, attached) }] : [];
  });
}

/** The group a file is drawn in. */
export function groupOf(groups: readonly TreeGroup[], path: string): FileKind | undefined {
  return groups.find(({ entries }) =>
    entries.some(
      ({ file, attached }) =>
        file.path === path || attached.some((each) => each.file.path === path),
    ),
  )?.kind;
}
