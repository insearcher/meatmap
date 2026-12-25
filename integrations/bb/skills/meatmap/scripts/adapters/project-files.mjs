// Document snapshots read only the explicitly named project tree. Other files in
// a checkout, the chat and the network are not input sources.
import { lstatSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { parseProject } from '../shared/core/documents.mjs';
import { marker, projectFiles, readPlain, visitProject } from '../shared/adapters/project-files.mjs';
import { readRevisions, treeFiles } from './notes.mjs';

export { marker, projectFiles };
const folders = ['docs', 'views', 'events', 'editions'];
const paths = [marker, ...folders.map((name) => name + '/')];
// Files outside the input set should not consume a limited history window.
const historyPaths = [marker, ...folders.map((name) => ':(glob)' + name + '/[!.]*.[mM][dD]')];
const note = /^[^/.][^/]*\.md$/i;
const wanted = (name) =>
  name === marker || folders.some((d) => name.startsWith(d + '/') && note.test(name.slice(d.length + 1)));

export function isDocumentProject(folder) {
  const stat = lstatSync(join(folder, marker), { throwIfNoEntry: false });
  if (!stat) return false;
  const text = readPlain(folder, marker);
  // A v2 flat notes directory can legitimately have a note named project.md.
  const clean = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const header = clean.match(/^---\n([\s\S]*?)\n---(?:\n|$)/);
  if (header && /^schema:/m.test(header[1])) return true;
  // An init marker with a damaged header must not quietly hide the entire
  // docs tree. Ordinary session notes may still be named project.md.
  const fields = header?.[1] ?? clean.split(/\n---(?:\n|$)/, 1)[0];
  if (
    /^(?:[ \t]*schema\b|id:\s*")/m.test(fields) &&
    lstatSync(join(folder, 'docs'), { throwIfNoEntry: false })
  )
    throw Error('Invalid document marker. Restore the schema in project.md.');
  return false;
}

// Local change detection only. The reader still checks the exact content hash.
export function projectStamp(folder) {
  const dir = realpathSync(folder);
  const hash = createHash('sha256');
  let count = 0;
  visitProject(dir, (name) => {
    const stat = lstatSync(join(dir, name), { bigint: true });
    if (!stat.isFile() || stat.nlink !== 1n || ++count > 5000) throw Error('invalid project file');
    hash.update(JSON.stringify(name) + [stat.ino, stat.ctimeNs, stat.mtimeNs, stat.size].join(':'));
  });
  return hash.digest('hex');
}

export function projectSeries(folder, limit) {
  const now = projectFiles(folder);
  const current = parseProject(now);
  if (!limit) return [{ model: current, sha: null }];
  let total = 0;
  const list = readRevisions(
    folder,
    limit,
    (dir, sha, prefix) => {
      const files = new Map(treeFiles(dir, sha, prefix, wanted, paths));
      for (const text of files.values()) total += Buffer.byteLength(text);
      if (total > 32 * 1024 * 1024) throw Error('history over 32 MiB, reduce --history');
      const model = parseProject(files);
      if (model.key !== current.key) throw Error('a different project occupied this folder');
      return { model, files };
    },
    historyPaths,
  );
  const last = list.at(-1).files;
  if (last.size !== now.size || [...now].some(([name, text]) => last.get(name) !== text))
    list.push({ model: current, sha: null });
  return list;
}
