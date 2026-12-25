import { execFileSync } from 'node:child_process';
import { readdirSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { check } from '../shared/core/fields.mjs';
import { MAX_NOTE, MAX_READ, readPlain } from '../shared/adapters/project-files.mjs';
import { inspect, inboxKeys } from '../core/graph.mjs';

export { MAX_NOTE, MAX_READ, readPlain };
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const isNote = (name) => !name.startsWith('.') && /\.md$/i.test(name);
const wanted = (name) => isNote(name) || name === 'inbox.txt';
const toSnapshot = (records) => {
  const files = new Map(records.filter(([name]) => isNote(name)));
  const inbox = inboxKeys(records.find(([name]) => name === 'inbox.txt')?.[1]);
  return { files, inbox, graph: inspect(files, inbox) };
};

export function readDirectory(folder) {
  const dir = realpathSync(folder);
  const names = readdirSync(dir).filter(wanted).sort();
  check(names.length <= 1000, 'expected a dedicated notes directory with at most 1000 files');
  let size = 0;
  const records = names.map((name) => {
    const value = readPlain(dir, name);
    size += Buffer.byteLength(value);
    check(size <= MAX_READ, 'notes exceed 12 MiB');
    return [name, value];
  });
  return toSnapshot(records);
}

function git(cwd, args, input) {
  const env = { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_NO_LAZY_FETCH: '1', GIT_TERMINAL_PROMPT: '0' };
  for (const name of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR', 'GIT_OBJECT_DIRECTORY'])
    delete env[name];
  try {
    return execFileSync('git', ['--no-pager', '--no-replace-objects', ...args], {
      cwd,
      env,
      timeout: 10000,
      input,
      stdio: ['pipe', 'pipe', 'pipe'],
      maxBuffer: MAX_READ + 1024 * 1024,
    });
  } catch (e) {
    throw Error('Git: ' + (e.stderr?.toString()?.trim().slice(0, 320) || e.message));
  }
}

// Only direct regular files, never checked out, followed through symlinks or filtered by external commands.
export function treeFiles(dir, sha, prefix, accept = wanted, folders = []) {
  const listing = decoder
    .decode(git(dir, ['ls-tree', '--full-tree', '-z', '-l', sha + ':' + prefix, '--', ...folders]))
    .split('\0')
    .filter(Boolean);
  const ids = [];
  let size = 0;
  for (const item of listing) {
    const tab = item.indexOf('\t'),
      name = item.slice(tab + 1);
    if (!accept(name)) continue;
    const [mode, kind, id, length] = item.slice(0, tab).trim().split(/\s+/);
    check(
      ['100644', '100755'].includes(mode) && kind === 'blob' && +length <= MAX_NOTE,
      'unsafe or oversized Git entry ' + name,
    );
    size += +length;
    check(size <= MAX_READ && ids.length < (folders.length ? 5000 : 1000), 'too much history');
    ids.push([name, id, +length]);
  }
  check(ids.length, 'empty revision');
  const batch = git(dir, ['cat-file', '--batch'], ids.map(([, id]) => id + '\n').join(''));
  let pos = 0;
  const records = ids.map(([name, id, n]) => {
    const end = batch.indexOf(10, pos);
    check(end >= pos && batch.toString('ascii', pos, end) === id + ' blob ' + n, 'invalid git blob');
    pos = end + 1;
    const value = decoder.decode(batch.subarray(pos, pos + n));
    pos += n + 1;
    return [name, value];
  });
  return records;
}

// Git is optional. Only explicit --history asks to embed old (possibly removed) notes.
export function readRevisions(folder, limit, read, paths = ['.']) {
  check(Number.isInteger(limit) && limit >= 1 && limit <= 30, 'history must be between 1 and 30');
  const dir = realpathSync(folder);
  const prefix = decoder
    .decode(git(dir, ['rev-parse', '--show-prefix']))
    .replace(/\n$/, '')
    .replace(/\/$/, '');
  const revisions = decoder
    .decode(git(dir, ['log', '--first-parent', '--format=%H', '-n', String(limit), '--', ...paths]))
    .trim()
    .split('\n')
    .filter(Boolean)
    .reverse();
  check(revisions.length, 'no commits for selected folder');
  const result = [];
  for (const sha of revisions) {
    try {
      result.push({ ...read(dir, sha, prefix), sha });
    } catch (e) {
      throw Error('Cannot replay ' + sha.slice(0, 8) + ': ' + e.message);
    }
  }
  return result;
}
export function history(folder, limit) {
  return readRevisions(folder, limit, (dir, sha, prefix) => toSnapshot(treeFiles(dir, sha, prefix)));
}
export function series(folder, limit) {
  const now = readDirectory(folder);
  if (!limit) return [now];
  const list = history(folder, limit),
    last = list.at(-1);
  if (JSON.stringify(last.graph) !== JSON.stringify(now.graph)) list.push(now);
  return list;
}
