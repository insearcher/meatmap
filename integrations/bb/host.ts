import { experimental_defineHostEntry } from '@get-bb/plugin-sdk';
import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { open } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, delimiter, dirname, isAbsolute, join, parse } from 'node:path';
import { marked } from 'marked';
import converter from './assets/okf.json';
import { articleLimit, articlePath, extractIndex, fileLimit, filePath, limit, searchScope, standaloneMap } from './snapshot';
import { articleText } from './skills/meatmap/scripts/shared/core/document-search.mjs';
import { norm } from './skills/meatmap/scripts/shared/core/model.mjs';
import { readPlain } from './skills/meatmap/scripts/adapters/notes.mjs';
import { documentStory } from './skills/meatmap/scripts/adapters/document-view.mjs';
import { projectStamp } from './skills/meatmap/scripts/adapters/project-files.mjs';
import { writeBB } from './skills/meatmap/scripts/cli/bb.mjs';
import { checkoutDigest, hostContract, linkDigest } from './project-contract';

function directory(path: string) {
  if (!isAbsolute(path) || path === parse(path).root || realpathSync(path) !== path ||
      !lstatSync(path).isDirectory()) throw Error('Invalid directory');
}

function marker(root: string) {
  directory(root);
  const info = lstatSync(join(root, '.meatmap'), { throwIfNoEntry: false });
  if (!info) return null;
  if (!info.isFile() || info.size > 1024) throw Error('Invalid marker');
  return linkDigest(readPlain(root, '.meatmap', true));
}

function runGit(folder: string, args: string[], maxBuffer: number, input?: string) {
  const env = { ...process.env };
  for (const key of Object.keys(env)) if (key.startsWith('GIT_')) delete env[key];
  return execFileSync('git', ['--no-pager', ...args], {
    cwd: folder, input: input ?? '', stdio: ['pipe', 'pipe', 'pipe'], timeout: 3000, maxBuffer,
    env: { ...env, GIT_OPTIONAL_LOCKS: '0', GIT_NO_LAZY_FETCH: '1', GIT_TERMINAL_PROMPT: '0' },
  });
}
function readGit(folder: string, maxBuffer = 32768) {
  return (...args: string[]) => runGit(folder, args, maxBuffer).toString('utf8').trimEnd();
}

// Use a fixed path from the verified commit. Uncommitted files in the
// checkout and the HTML shell are never passed to the reader.
function committedMap(folder: string, head: string) {
  const entry = readGit(folder)('--no-replace-objects', 'ls-tree', '-l', head, '--', 'docs/index.html');
  const match = /^100644 blob ([0-9a-f]{40}|[0-9a-f]{64}) +([0-9]+)\tdocs\/index\.html$/.exec(entry);
  const maxBytes = 32 * 1024 * 1024;
  if (!match || Number(match[2]) > maxBytes) throw Error('Missing or oversized standalone map');
  const html = readGit(folder, maxBytes)('--no-replace-objects', 'cat-file', 'blob', match[1]);
  return standaloneMap(html, head);
}

// The first python3 on PATH may lack PyYAML, as the one in /usr/bin on macOS does.
function pythonWithYaml(env: NodeJS.ProcessEnv) {
  for (const folder of (env.PATH ?? '').split(delimiter).filter(isAbsolute)) {
    const python = join(folder, 'python3');
    try {
      execFileSync(python, ['-IB', '-c', 'import yaml'], { stdio: 'ignore', timeout: 5000, env });
      return python;
    } catch {}
  }
  throw Error('Expected Python 3 with PyYAML');
}

// Convert the committed OKF pages. The descriptor and the Markdown in the
// folders it names leave the repository for the time of one build. A file that
// a page links to is kept with the map. Drafts, symlinks and addresses outside
// the checkout are never read.
const filesLimit = 64 * 1024 * 1024;
const segment = /^(?!\.)[^\\/\0-\x1f\x7f]+$/;
function committedPages(folder: string, head: string) {
  const list = (...args: string[]) => runGit(folder, ['--no-replace-objects', 'ls-tree', '-z', '--full-tree', ...args], 32 << 20)
    .toString('utf8').split('\0').filter(Boolean).map((row) => {
      const match = /^(\d{6}) (blob|tree|commit) ([0-9a-f]{40}|[0-9a-f]{64})\t(.+)$/s.exec(row);
      if (!match) throw Error('Unexpected tree entry');
      return { mode: match[1], oid: match[3], path: match[4] };
    });
  const read = (files: { mode: string; oid: string; path: string }[], max = 40 << 20) => {
    const data = runGit(folder, ['--no-replace-objects', 'cat-file', '--batch'], max,
      files.map(({ oid }) => oid + '\n').join(''));
    let at = 0;
    return files.map(({ mode, oid, path }) => {
      const end = data.indexOf(10, at);
      const [id, type, size] = data.toString('latin1', at, end).split(' ');
      if ((mode !== '100644' && mode !== '100755') || id !== oid || type !== 'blob' || end < 0)
        throw Error('Expected a regular committed file');
      const body = data.subarray(end + 1, end + 1 + Number(size));
      at = end + 2 + Number(size);
      return { path, body };
    });
  };
  const [descriptor] = read(list(head, '--', 'map.json').slice(0, 1));
  const { sources } = JSON.parse(descriptor.body.toString('utf8'));
  const roots: string[] = sources.map(({ local }: { local: unknown }) => {
    if (typeof local !== 'string' || !local.split('/').every((part) => segment.test(part)))
      throw Error('Expected folders of this repository');
    return local;
  });
  const visible = list('-r', head).filter(({ path }) => path.split('/').every((part) => segment.test(part)));
  const pages = visible.filter(({ path }) => /\.md$/i.test(path) && roots.some((root) => path.startsWith(root + '/')));
  // A page that is not a regular file stops the build. A link to one stays text.
  const tree = visible.filter(({ mode }) => mode.startsWith('100'));
  if (!pages.length || pages.length > 2000) throw Error('Expected 1 to 2000 pages');

  const work = mkdtempSync(join(realpathSync(tmpdir()), 'meatmap-okf-'));
  try {
    const put = (path: string, body: string | Buffer) => {
      mkdirSync(dirname(join(work, path)), { recursive: true, mode: 0o700 });
      writeFileSync(join(work, path), body, { flag: 'wx', mode: 0o600 });
    };
    for (const [name, code] of Object.entries(converter)) put('code/' + name, code);
    for (const { path, body } of [descriptor, ...read(pages)]) put('base/' + path, body);
    const listing = join(work, 'files.json');
    put('files.json', JSON.stringify(tree.map(({ path }) => path)));
    const env = { PATH: process.env.PATH, LC_ALL: 'C.UTF-8' };
    execFileSync(pythonWithYaml(env), ['-IB', join(work, 'code/convert.py'), join(work, 'base'), join(work, 'project'), listing], {
      cwd: work, stdio: ['ignore', 'pipe', 'pipe'], timeout: 30000, maxBuffer: 1 << 20, env,
    });
    const story = documentStory(join(work, 'project'), {});
    const [frame] = story.frames;
    const used = new Set<string>(JSON.parse(readFileSync(listing, 'utf8')));
    const linked = tree.filter(({ path }) => used.has(path)).slice(0, 2000);
    const sizes = runGit(folder, ['--no-replace-objects', 'cat-file', '--batch-check=%(objectsize)'], 1 << 20,
      linked.map(({ oid }) => oid + '\n').join('')).toString('latin1').split('\n').map(Number);
    let total = 0;
    // The text of a link stays readable when its file is too large to keep.
    const kept = linked.filter((_, i) => sizes[i] <= fileLimit && (total += sizes[i]) <= filesLimit);
    const attached = read(kept, filesLimit + (1 << 20)).map(({ path, body }) =>
      ({ path, body, digest: createHash('sha256').update(body).digest('hex') }));
    const files = Object.fromEntries(attached.map(({ path, digest }) => [path, digest]));
    return { attached, story: { ...story, frames: [{ ...frame, sha: head, label: 'Map at ' + head.slice(0, 8), files }] } };
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

// Keep each file under its own digest and name, so BB can show both the right
// viewer and a readable tab. BB opens text files in an editor, so a reader can
// save over a copy. Put the committed text back and leave the edit next to it.
function saveFiles(storage: string, index: string, attached: { path: string; digest: string; body: Buffer }[]) {
  return attached.map(({ path, digest, body }) => {
    const dest = join(storage, filePath(index, path, digest));
    mkdirSync(dirname(dest), { recursive: true, mode: 0o700 });
    directory(dirname(dest));
    const before = lstatSync(dest, { throwIfNoEntry: false });
    if (before) {
      if (!before.isFile() || before.nlink !== 1) throw Error('Conflicting file');
      if (readFileSync(dest).equals(body)) return dest;
      renameSync(dest, join(dirname(dest), 'edited-' + Date.now() + '-' + basename(dest)));
    }
    const temp = dest + '.tmp-' + randomUUID();
    writeFileSync(temp, body, { flag: 'wx', mode: 0o600 });
    renameSync(temp, dest);
    return dest;
  });
}

function checkout(folder: string, link: string) {
  directory(folder);
  const git = readGit(folder);
  const [root, head, ref, extra] = git('rev-parse', '--show-toplevel', 'HEAD', '--symbolic-full-name', 'HEAD').split('\n');
  const origin = git('remote', 'get-url', '--all', 'origin').toLowerCase()
    .replace(/^git@github\.com:/, 'https://github.com/').replace(/\.git$/, '');
  if (!root || realpathSync(root) !== folder || extra !== undefined || !/^[a-f0-9]{40,64}$/.test(head) ||
      !ref?.startsWith('refs/heads/') || checkoutDigest(origin, ref.slice('refs/heads/'.length)) !== link)
    throw Error('Wrong checkout');
  return head;
}

// This worker keeps only recent file signatures. BB owns the immutable Markdown
// cache. Avoid reading bodies, replaying Git or rewriting the index on idle polls.
const cache = new Map<string, { stamp: string; index: string; files: string[]; saved: string; revision: string }>();
function indexSignature(path: string) {
  const stat = lstatSync(path, { throwIfNoEntry: false, bigint: true });
  return stat?.isFile() && stat.nlink === 1n ? [stat.ino, stat.ctimeNs, stat.size].join(':') : '';
}
async function reportText(path: string, max: number, signal: AbortSignal) {
  signal.throwIfAborted();
  directory(dirname(path));
  const stat = lstatSync(path);
  if (!stat.isFile() || stat.nlink !== 1 || stat.size > max) throw Error('Invalid report');
  const handle = await open(path, 'r');
  try {
    const current = await handle.stat();
    if (current.ino !== stat.ino || current.dev !== stat.dev || current.size !== stat.size)
      throw Error('Report changed');
    return await handle.readFile({ encoding: 'utf8', signal });
  } finally {
    await handle.close();
  }
}

export default experimental_defineHostEntry({
  contract: hostContract,
  handlers: {
    async search({ storage, file, stamp, ...scope }, { signal }) {
      try {
        const term = norm(scope.query);
        if (!term) throw Error('Empty query');
        directory(storage);
        const path = join(storage, file);
        const signature = indexSignature(path);
        const snapshot = extractIndex(await reportText(path, limit, signal));
        if (createHash('sha256').update(snapshot).digest('hex') !== stamp) return { status: 'stale' as const };
        const nodes = searchScope(JSON.parse(snapshot), scope);
        if (!nodes) return { status: 'stale' as const };
        const ids = [];
        for (const { id, title, article } of nodes) {
          const body = await reportText(join(storage, articlePath(file, article)), articleLimit, signal);
          if (!body.startsWith('# ' + title + '\n') || createHash('sha256').update(body).digest('hex') !== article)
            throw Error('Invalid article');
          if (norm(articleText(marked.lexer(body))).includes(term)) ids.push(id);
        }
        if (signature !== indexSignature(path)) return { status: 'stale' as const };
        return { status: 'ready' as const, ids };
      } catch {
        return { status: 'unavailable' as const };
      }
    },
    async inspect({ root }) {
      try { directory(root); } catch { return { status: 'unavailable' as const }; }
      try {
        const link = marker(root);
        return link ? { status: 'linked' as const, link } : { status: 'missing' as const };
      } catch {
        return { status: 'invalid' as const };
      }
    },
    async matches({ root, folder, local, link, ref }) {
      try {
        return marker(root) === (local ? null : link) && checkout(folder, link) === ref;
      } catch {
        return false;
      }
    },
    async refresh({ root, folder, owner, storage, scope, link, history, local, standalone, okf }, { signal }) {
      // Both modes follow the commit and leave uncommitted edits aside.
      const committed = standalone ? 'standalone' : okf ? 'okf' : null;
      if (committed && (!local || history || (standalone && okf))) return { status: 'mismatch' as const };
      const current = () => {
        if (marker(root) !== (local ? null : link)) throw Error('Binding changed');
        return checkout(folder, link);
      };
      let head;
      try {
        head = current();
        directory(storage);
      } catch {
        return { status: 'mismatch' as const };
      }
      try {
        const identity = committed ? [scope, link, committed] : [scope, link];
        const name = 'project-' + createHash('sha256').update(JSON.stringify(identity)).digest('hex').slice(0, 32);
        const file = 'reports/meatmap-' + name + '.json';
        const destination = join(storage, file);
        const stamp = () => JSON.stringify([folder, history, head, committed ?? projectStamp(folder)]);
        const start = stamp();
        let entry = cache.get(destination);
        if (!entry || entry.stamp !== start || entry.index !== indexSignature(destination) ||
            entry.saved !== entry.files.map(indexSignature).join()) {
          const { story, attached } = okf ? committedPages(folder, head) : {
            story: standalone ? committedMap(folder, head)
              : documentStory(folder, history ? { '--history': String(history) } : {}),
            attached: [],
          };
          if (current() !== head || start !== stamp() || signal.aborted) return { status: 'broken' as const };
          // Files first, index last, as with the articles.
          const files = saveFiles(storage, file, attached);
          writeBB(story, name, storage, { lazy: true });
          const index = indexSignature(destination);
          if (!index) throw Error('Missing index');
          entry = { stamp: start, index, files, saved: files.map(indexSignature).join(), revision: createHash('sha256').update(JSON.stringify(story)).digest('hex') };
          if (cache.size >= 64) cache.delete(cache.keys().next().value!);
          cache.set(destination, entry);
        }
        return { status: 'ready' as const, owner, file, revision: entry.revision };
      } catch {
        return { status: 'broken' as const };
      }
    },
  },
});
