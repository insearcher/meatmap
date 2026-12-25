import { spawnSync } from 'node:child_process';
import {
  closeSync,
  constants as F,
  fstatSync,
  lstatSync,
  openSync,
  opendirSync,
  readSync,
  realpathSync,
} from 'node:fs';
import { devNull } from 'node:os';
import { basename, dirname, isAbsolute, join, resolve, sep } from 'node:path';

const MAX_COMMITS = 200;
const MAX_BYTES = 1024 * 1024;
const oid = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i;
const decoder = new TextDecoder('utf-8', { fatal: true });

// Bound the actual read, including for a file that grows after the size check.
function read(file, limit = MAX_BYTES) {
  const fd = openSync(file, F.O_RDONLY | F.O_NOFOLLOW | F.O_NONBLOCK);
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.size > limit) throw Error();
    const data = Buffer.alloc(stat.size + 1);
    if (readSync(fd, data) !== stat.size) throw Error();
    return data.subarray(0, stat.size);
  } finally {
    closeSync(fd);
  }
}

function localPath(path) {
  if (typeof path !== 'string' || !path.trim() || /[\x00-\x1f\x7f]|^[/\\]{2}/.test(path)) return false;
  const local = sep === '\\' ? path.replace(/^[a-z]:[/\\]/i, '') : path;
  return !local.includes(':');
}

// Preserve the supplied components until realpath has checked them, including before "..".
const from = (dir, path) => (isAbsolute(path) ? path : dir + sep + path);

function config(file, nodes) {
  let data, folder;
  try {
    if (!localPath(file)) throw Error();
    folder = realpathSync.native(dirname(file));
    data = JSON.parse(decoder.decode(read(file)));
  } catch {
    throw Error('Git config: expected a readable UTF-8 JSON file up to 1 MiB');
  }
  const fields = (item, keys) =>
    item &&
    typeof item === 'object' &&
    !Array.isArray(item) &&
    Object.keys(item).every((k) => keys.includes(k));
  const check = (ok, why) => {
    if (!ok) throw Error('Git config: ' + why);
  };
  check(fields(data, ['version', 'repositories']) && data.version === 1, 'expected version 1');
  const repos = data.repositories;
  check(Array.isArray(repos) && repos.length && repos.length <= 8, 'expected 1 to 8 repositories');
  const names = new Set();
  const ids = new Set(nodes.map((n) => n.id));
  return repos.map((repo, i) => {
    const at = 'repositories[' + i + ']';
    check(fields(repo, ['name', 'path', 'base', 'links']), 'invalid ' + at);
    const { name, path, base, links = [] } = repo;
    check(
      typeof name === 'string' && /^[\p{L}\p{N}][\p{L}\p{N}_.-]{0,63}$/u.test(name) && !names.has(name),
      'invalid or duplicate name in ' + at,
    );
    names.add(name);
    check(localPath(path), 'expected a local path in ' + at);
    check(typeof base === 'string' && oid.test(base), 'expected full base SHA in ' + at);
    check(Array.isArray(links), 'invalid links in ' + at);
    const bySha = new Map();
    for (const [j, link] of links.entries()) {
      const where = at + '.links[' + j + ']';
      check(fields(link, ['sha', 'nodes']), 'invalid ' + where);
      const { sha, nodes: targets } = link;
      check(
        typeof sha === 'string' && oid.test(sha) && sha.length === base.length && !bySha.has(sha.toLowerCase()),
        'invalid or duplicate SHA in ' + where,
      );
      check(
        Array.isArray(targets) && targets.length && new Set(targets).size === targets.length,
        'invalid nodes in ' + where,
      );
      check(targets.every((id) => typeof id === 'string' && ids.has(id)), 'unknown node id in ' + where);
      bySha.set(sha.toLowerCase(), targets);
    }
    return { name, path: from(folder, path), base: base.toLowerCase(), bySha };
  });
}

// Never inherit repository selection, injected config, trace files, credentials or transports.
const env = {
  PATH: '/usr/bin:/bin',
  LC_ALL: 'C',
  GIT_CONFIG_GLOBAL: devNull,
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_ATTR_NOSYSTEM: '1',
  GIT_OPTIONAL_LOCKS: '0',
  GIT_TERMINAL_PROMPT: '0',
  GIT_NO_LAZY_FETCH: '1',
  GIT_ALLOW_PROTOCOL: '',
};

function run(cwd, gitDir, args, input) {
  const result = spawnSync(
    'git',
    [
      '--no-pager',
      '--no-replace-objects',
      '--git-dir=' + gitDir,
      '-c', 'core.hooksPath=' + devNull,
      '-c', 'core.fsmonitor=',
      '-c', 'core.excludesFile=' + devNull,
      '-c', 'core.attributesFile=' + devNull,
      '-c', 'core.commitGraph=false',
      ...args,
    ],
    { cwd, env, input, stdio: 'pipe', maxBuffer: MAX_BYTES, timeout: 5000, killSignal: 'SIGKILL' },
  );
  // Even a successful status can warn about a directory it could not read.
  if (result.error || result.status !== 0 || result.stderr.length) throw Error();
  return result.stdout;
}

const stat = (path) => lstatSync(path, { throwIfNoEntry: false });
function directory(path) {
  const dir = realpathSync.native(path);
  if (dir !== resolve(path) || !stat(dir)?.isDirectory()) throw Error();
  return dir;
}

function repository(path) {
  const cwd = directory(path);
  const dot = join(cwd, '.git');
  let gitDir = dot,
    common = dot;
  // A gitfile is valid here only for a linked worktree with a matching backlink.
  if (stat(dot)?.isFile()) {
    const pointer = (file, prefix = '') => {
      const line = decoder.decode(read(file, 8192)).replace(/\r?\n$/, '');
      const target = line.slice(prefix.length);
      if (!line.startsWith(prefix) || !localPath(target)) throw Error();
      return from(dirname(file), target);
    };
    gitDir = directory(pointer(dot, 'gitdir: '));
    if (basename(dirname(gitDir)) !== 'worktrees') throw Error();
    common = directory(pointer(join(gitDir, 'commondir')));
    const back = pointer(join(gitDir, 'gitdir'));
    if (dirname(gitDir) !== join(common, 'worktrees') || realpathSync.native(back) !== dot) throw Error();
  } else if (!stat(dot)?.isDirectory() || stat(join(dot, 'commondir'))) throw Error();

  for (const entry of ['objects', 'objects/info', 'objects/pack', 'refs', 'info', 'packed-refs', 'shallow'])
    if (stat(join(common, entry))?.isSymbolicLink()) throw Error();
  if (stat(join(common, 'objects/info/alternates')) || stat(join(common, 'info/grafts'))) throw Error();
  if (!stat(join(gitDir, 'HEAD'))?.isFile()) throw Error();

  // Inspect keys without loading the repo or following includes. A status refresh can
  // run clean/process filters even when hooks, pagers and optional locks are disabled.
  let filters = false;
  for (const file of [join(common, 'config'), join(gitDir, 'config.worktree')]) {
    if (!stat(file)) continue;
    const args = ['config', '--file', '-', '--no-includes', '--name-only', '--null', '--list'];
    const keys = run(cwd, devNull, args, read(file)).toString().toLowerCase().split('\0');
    for (const key of keys) {
      if (/^(include(if)?\.|core\.worktree$|extensions\.partialclone$|remote\..*\.promisor$)/.test(key))
        throw Error();
      if (/^(filter\.|diff\.external$|diff\..*\.(command|textconv)$)/.test(key)) filters = true;
    }
  }
  const git = (args, input) => run(cwd, gitDir, args, input);
  return { cwd, gitDir, git, filters };
}

function snapshot({ git, cwd }) {
  const output = git([
    'rev-parse',
    '--show-toplevel',
    '--is-shallow-repository',
    'HEAD',
    '--symbolic-full-name',
    'HEAD',
  ]);
  const rows = output.toString().split('\n');
  if (rows.length !== 5 || rows.pop() !== '') throw Error();
  const [root, shallow, head, ref] = rows;
  if (root !== cwd || !['true', 'false'].includes(shallow) || !oid.test(head) || !ref) throw Error();
  return { head, shallow: shallow === 'true', output };
}

function history(git, { head, shallow }, { base, bySha }, commits) {
  if (shallow) return 'Repository history is incomplete';
  if (head.length !== base.length) return 'Base SHA format differs from the repository format';
  const types = git(['cat-file', '--batch-check=%(objectname) %(objecttype)'], base + '\n' + head + '\n');
  if (types.toString() !== base + ' commit\n' + head + ' commit\n') return 'Base or HEAD unavailable';
  try {
    git(['merge-base', '--is-ancestor', base, head]);
  } catch {
    return 'Could not verify the base in the history of HEAD';
  }
  const list = git([
    'rev-list',
    '--date-order',
    '--max-count=' + (MAX_COMMITS + 1),
    base + '..' + head,
    '--',
  ]);
  const shas = list.toString().split('\n');
  if (shas.pop() !== '' || (base !== head && shas[0] !== head)) throw Error();
  const seen = new Set();
  for (const sha of shas.slice(0, MAX_COMMITS)) {
    if (!oid.test(sha) || sha.length !== head.length || sha === base || seen.has(sha)) throw Error();
    seen.add(sha);
    commits.push({ sha, nodes: bySha.get(sha) || [] });
  }
  if (shas.length > MAX_COMMITS) return 'Range exceeds ' + MAX_COMMITS + ' commits';
  if ([...bySha.keys()].some((sha) => !seen.has(sha))) return 'Some links fall outside the commit range';
  return null;
}

function worktree({ gitDir, git, filters }) {
  const index = stat(join(gitDir, 'index'));
  if (filters || (index && !index.isFile())) throw Error();
  // Reading a split index can update sharedindex.* mtimes even with optional locks off.
  const dir = opendirSync(gitDir);
  try {
    for (let entry; (entry = dir.readSync()); ) if (entry.name.startsWith('sharedindex.')) throw Error();
  } finally {
    dir.closeSync();
  }
  // Count gitlink changes in this index without running status inside submodules.
  const output = git([
    '-c', 'status.submoduleSummary=false',
    'status',
    '--porcelain=v1',
    '-z',
    '--untracked-files=all',
    '--ignore-submodules=dirty',
    '--renames',
    '--no-ahead-behind',
  ]);
  const records = output.toString('latin1').split('\0');
  if (records.pop() !== '') throw Error();
  const counts = { staged: 0, unstaged: 0, untracked: 0 };
  for (let i = 0; i < records.length; i++) {
    const record = records[i];
    if (record.startsWith('?? ')) {
      counts.untracked++;
      continue;
    }
    if (!/^[ MTADRCU]{2} /.test(record)) throw Error();
    if (record[0] !== ' ') counts.staged++;
    if (record[1] !== ' ') counts.unstaged++;
    if (/[RC]/.test(record.slice(0, 2)) && !records[++i]) throw Error();
  }
  return counts;
}

function coverage(spec) {
  const { name, base } = spec;
  const unavailable = {
    name,
    base,
    head: null,
    complete: false,
    reason: 'Repository or HEAD unavailable',
    commits: [],
    worktree: null,
  };
  try {
    const repo = repository(spec.path);
    const start = snapshot(repo);
    const result = { ...unavailable, head: start.head, commits: [] };
    try {
      result.reason = history(repo.git, start, spec, result.commits);
    } catch {
      result.reason = 'Could not check commit history';
    }
    try {
      result.worktree = worktree(repo);
    } catch {
      result.reason ||= 'Working tree status unavailable';
    }
    if (!snapshot(repo).output.equals(start.output))
      return { ...unavailable, reason: 'Branch or HEAD changed during the check' };
    result.complete = result.reason === null;
    return result;
  } catch {
    return unavailable;
  }
}

export function gitCoverage(configFile, nodes) {
  const repositories = config(configFile, nodes).map(coverage);
  return { checkedAt: new Date().toISOString(), repositories };
}
