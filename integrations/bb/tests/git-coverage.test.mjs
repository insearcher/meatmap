import test from 'node:test';
import assert from 'node:assert/strict';
import childProcess, { execFileSync } from 'node:child_process';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync as put,
} from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { devNull, tmpdir } from 'node:os';
import { join } from 'node:path';
import { gitCoverage } from '../skills/meatmap/scripts/adapters/git-coverage.mjs';

const nodes = Object.freeze([Object.freeze({ id: 'report', revision: 'unchanged' }), { id: 'step' }]);
const clean = { staged: 0, unstaged: 0, untracked: 0 };
const unknown = '1'.repeat(40);

function fixture(t) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'private-coverage-')));
  t.after(() => rmSync(root, { recursive: true }));
  mkdirSync(join(root, 'notes'));
  const file = join(root, 'notes', 'git.json');
  const run = (...repositories) => {
    put(file, JSON.stringify({ version: 1, repositories }));
    return gitCoverage(file, nodes);
  };
  const project = (name = 'app', format = 'sha1') => {
    const path = join(root, 'private ' + name);
    mkdirSync(path);
    let timestamp = 1700000000;
    const command = (args, input) => {
      const date = timestamp++ + ' +0000';
      return execFileSync(
        'git',
        [
          '-c', 'user.name=Private Author',
          '-c', 'user.email=private@example.invalid',
          '-c', 'core.hooksPath=' + devNull,
          '-c', 'commit.gpgSign=false',
          ...args,
        ],
        {
          cwd: path,
          env: {
            PATH: process.env.PATH,
            HOME: root,
            GIT_CONFIG_GLOBAL: devNull,
            GIT_CONFIG_NOSYSTEM: '1',
            GIT_AUTHOR_DATE: date,
            GIT_COMMITTER_DATE: date,
            GIT_ALLOW_PROTOCOL: '',
          },
          stdio: 'pipe',
          encoding: 'utf8',
          input,
        },
      ).trim();
    };
    const git = (...args) => command(args);
    const commit = (message) => {
      git('commit', '--allow-empty', '-qm', message);
      return git('rev-parse', 'HEAD');
    };
    git('init', '-q', '--template=', '-b', 'private-main', '--object-format=' + format);
    put(join(path, 'private-file'), 'private contents');
    git('add', '--', 'private-file');
    const base = commit('private base ' + name);
    return { path, git, command, commit, base, spec: { name, path, base } };
  };
  return { root, file, project, run };
}

function incomplete(result) {
  assert.equal(result.complete, false);
  assert.match(result.reason, /[a-z]/i);
  assert.ok(result.reason.length < 100);
  assert.doesNotMatch(JSON.stringify(result), /private|fatal|warning|https?:|example\.invalid/i);
}

test('merge includes both sides and their shared ancestor once, newest first, excluding base', (t) => {
  const { project, run } = fixture(t);
  const { git, commit, base, path } = project();
  const common = commit('private shared work');
  git('switch', '-qc', 'private-feature');
  const feature = commit('private topic');
  git('switch', '-q', 'private-main');
  const main = commit('private main work');
  git('merge', '-q', '--no-ff', '-m', 'private merge', 'private-feature');
  const head = git('rev-parse', 'HEAD');
  appendFileSync(join(path, '.git/config'), '[remote "origin"]\nurl = https://private.invalid/repo\n');
  const spec = {
    name: 'app',
    path: '../private app',
    base: base.toUpperCase(),
    links: [
      { sha: feature.toUpperCase(), nodes: ['step', 'report'] },
      { sha: head, nodes: ['report'] },
    ],
  };
  const output = run(spec);
  assert.equal(new Date(output.checkedAt).toISOString(), output.checkedAt);
  assert.deepEqual(output.repositories, [
    {
      name: 'app',
      base,
      head,
      complete: true,
      reason: null,
      commits: [
        { sha: head, nodes: ['report'] },
        { sha: main, nodes: [] },
        { sha: feature, nodes: ['step', 'report'] },
        { sha: common, nodes: [] },
      ],
      worktree: clean,
    },
  ]);
  assert.deepEqual(run(spec).repositories, output.repositories);
  assert.doesNotMatch(JSON.stringify(output), /private|example\.invalid|https?:|unchanged/i);
});

test('HEAD=base, overlapping changes, rename with newline, individual untracked files, no index writes', (t) => {
  const { project, run } = fixture(t);
  const { path, git, commit, spec } = project();
  const old = '?? private original\nname';
  put(join(path, old), 'distinct file');
  git('add', '--', old);
  const base = commit('before rename');
  git('mv', '--', old, 'private renamed');
  put(join(path, 'private-file'), 'in index');
  git('add', '--', 'private-file');
  put(join(path, 'private-file'), 'different again');
  mkdirSync(join(path, 'private-dir'));
  for (const f of ['one', 'two\nlines']) put(join(path, 'private-dir', f), 'private diff');
  const index = join(path, '.git/index');
  const before = [readFileSync(index), statSync(index).mtimeMs];
  const [result] = run({ ...spec, base }).repositories;
  assert.deepEqual(result, {
    name: 'app',
    base,
    head: base,
    complete: true,
    reason: null,
    commits: [],
    worktree: { staged: 2, unstaged: 1, untracked: 2 },
  });
  assert.deepEqual([readFileSync(index), statSync(index).mtimeMs], before);
  assert.ok(!existsSync(index + '.lock'));
});

test('a staged gitlink counts as one file and nested contents are not counted', (t) => {
  const { project, run } = fixture(t);
  const { git, path, spec, base } = project();
  mkdirSync(join(path, 'private-module'));
  put(join(path, 'private-module', 'private-file'), 'inside');
  git('update-index', '--add', '--cacheinfo', '160000,' + base + ',private-module');
  const [result] = run(spec).repositories;
  assert.deepEqual(result.worktree, { ...clean, staged: 1 });
});

test('independent projects in config order, SHA-256, unavailable path, links scoped to one project', (t) => {
  const { project, run, root } = fixture(t);
  const a = project('z');
  const b = project('a', 'sha256');
  const shaA = a.commit('private a');
  const shaB = b.commit('private b');
  const [first, missing, last] = run(
    { ...a.spec, links: [{ sha: shaA, nodes: ['report'] }] },
    { name: 'gone', base: a.base, path: join(root, 'private-absent') },
    b.spec,
  ).repositories;
  assert.deepEqual(first.commits, [{ sha: shaA, nodes: ['report'] }]);
  assert.equal(first.complete, true);
  incomplete(missing);
  assert.equal(missing.head, null);
  assert.equal(missing.worktree, null);
  assert.equal(last.complete, true);
  assert.equal(last.head.length, 64);
  assert.deepEqual(last.commits, [{ sha: shaB, nodes: [] }]);
});

test('rejects invalid config, arbitrary revisions and unknown nodes without disclosing raw input', (t) => {
  const { run, file } = fixture(t);
  const spec = { name: 'app', path: '.', base: unknown };
  const link = { sha: 'a'.repeat(40), nodes: ['step'] };
  for (const data of ['private non-JSON', '{}', '{"version":2}', 'x'.repeat(1024 * 1024 + 1)]) {
    put(file, data);
    assert.throws(() => gitCoverage(file, nodes), /^Error: Git config: (?!.*private)/);
  }
  assert.throws(() => run(), /1 to 8/);
  assert.throws(() => run(...Array.from({ length: 9 }, (_, i) => ({ ...spec, name: 'a' + i }))), /1 to 8/);
  assert.throws(() => run(spec, spec), /duplicate name/);
  for (const bad of [
    { name: '../secret' }, { name: '' }, { name: 'a'.repeat(65) }, { path: '' }, { path: 'a\0b' },
    { path: 'https://private.invalid' }, { path: 'private@host:repo' }, { path: '//host/share' },
    { base: 'HEAD~1' }, { base: '--all' }, { base: unknown.slice(1) }, { base: unknown + '..HEAD' },
    { links: null }, { links: [null] }, { links: [link, link] }, { links: [{ ...link, sha: 'HEAD' }] },
    { links: [{ ...link, nodes: ['step', 'step'] }] }, { links: [{ ...link, nodes: [] }] }, { typo: true },
  ]) assert.throws(() => run({ ...spec, ...bad }), /^Error: Git config: (?!.*private)/);
  assert.throws(
    () => run({ ...spec, links: [{ ...link, nodes: ['private-missing'] }] }),
    /^Error: Git config: unknown node id in repositories\[0\]\.links\[0\]$/,
  );
});

test('diverged history, absent/non-commit base, links outside the range and shallow history stay incomplete', (t) => {
  const { project, run } = fixture(t);
  const { git, commit, spec, path, base } = project();
  git('switch', '-qc', 'private-side');
  const side = commit('private lost work');
  git('switch', '-q', 'private-main');
  const head = commit('private other work');
  for (const bad of [side, unknown, git('rev-parse', 'HEAD^{tree}')]) {
    const [result] = run({ ...spec, base: bad }).repositories;
    incomplete(result);
    assert.deepEqual(result.commits, []);
  }
  for (const sha of [base, side, unknown]) {
    const links = [{ sha, nodes: ['report'] }, { sha: head, nodes: ['step'] }];
    const [result] = run({ ...spec, links }).repositories;
    incomplete(result);
    assert.deepEqual(result.commits, [{ sha: head, nodes: ['step'] }]);
  }
  put(join(path, '.git/shallow'), base + '\n');
  incomplete(run(spec).repositories[0]);
});

test('replace refs cannot hide commits, missing intermediate object and corrupt index fail independently', (t) => {
  const { project, run } = fixture(t);
  const { commit, spec, path, base } = project();
  const middle = commit('private middle');
  const head = commit('private tip');
  const meta = join(path, '.git');
  mkdirSync(join(meta, 'refs/replace'));
  put(join(meta, 'refs/replace', head), base + '\n');
  const [whole] = run(spec).repositories;
  assert.equal(whole.complete, true);
  assert.deepEqual(whole.commits.map((c) => c.sha), [head, middle]);
  const object = join(meta, 'objects', middle.slice(0, 2), middle.slice(2));
  const hidden = join(meta, 'private-hidden');
  renameSync(object, hidden);
  const [broken] = run(spec).repositories;
  incomplete(broken);
  assert.deepEqual(broken.worktree, clean);
  renameSync(hidden, object);
  put(join(meta, 'index'), 'private invalid index');
  const [badIndex] = run(spec).repositories;
  incomplete(badIndex);
  assert.equal(badIndex.worktree, null);
  assert.deepEqual(badIndex.commits, whole.commits);
});

test('200 commits fit exactly, 201 keep only the newest 200 and never claim completeness', (t) => {
  const { project, run } = fixture(t);
  const { command, commit, base, spec } = project();
  const stream = Array.from({ length: 200 }, (_, i) =>
    'commit refs/heads/private-main\ncommitter Private <private@example.invalid> ' +
      (1700000100 + i) + ' +0000\ndata 1\nx\n' + (i ? '' : 'from ' + base + '\n') + '\n',
  ).join('');
  command(['fast-import', '--quiet'], stream);
  const [full] = run(spec).repositories;
  assert.equal(full.complete, true);
  assert.equal(full.commits.length, 200);
  const newest = commit('private one more');
  const [truncated] = run(spec).repositories;
  incomplete(truncated);
  assert.match(truncated.reason, /200/);
  assert.deepEqual(truncated.commits, [{ sha: newest, nodes: [] }, ...full.commits.slice(0, 199)]);
});

test('no parent discovery, bogus gitfile, symlink or environment redirection, real linked worktree works', (t) => {
  const { root, project, run } = fixture(t);
  const { git, path, spec, base } = project();
  const other = project('other');
  const linked = join(root, 'private-linked');
  git('worktree', 'add', '-q', '--detach', linked, 'HEAD');
  const child = join(path, 'private-child');
  mkdirSync(child);
  const fake = join(root, 'private-fake');
  mkdirSync(fake);
  put(join(fake, '.git'), 'gitdir: ' + join(other.path, '.git') + '\n');
  const symbolic = join(root, 'private-symbolic');
  mkdirSync(symbolic);
  symlinkSync(join(other.path, '.git'), join(symbolic, '.git'));
  const wrongTree = project('redirected');
  appendFileSync(join(wrongTree.path, '.git/config'), '[core]\nworktree = ' + other.path + '\n');
  const trace = join(root, 'private-trace');
  const previous = process.env;
  process.env = {
    ...previous,
    PATH: root,
    GIT_DIR: join(other.path, '.git'),
    GIT_WORK_TREE: other.path,
    GIT_INDEX_FILE: join(root, 'no-index'),
    GIT_OBJECT_DIRECTORY: root,
    GIT_COMMON_DIR: root,
    GIT_CONFIG_COUNT: '1',
    GIT_CONFIG_KEY_0: 'core.worktree',
    GIT_CONFIG_VALUE_0: other.path,
    GIT_TRACE: trace,
  };
  t.after(() => {
    process.env = previous;
  });
  for (const target of [child, fake, symbolic, wrongTree.path, join(path, '.git'), path + '/absent/..']) {
    const [result] = run({ ...spec, path: target }).repositories;
    incomplete(result);
    assert.equal(result.head, null);
  }
  const [result] = run({ ...spec, path: linked }).repositories;
  assert.equal(result.head, base);
  assert.equal(result.complete, true);
  assert.ok(!existsSync(trace));
});

test('partial clones and external object stores are rejected before reading refs or requesting objects', (t) => {
  const { project, run } = fixture(t);
  const partial = project('partial');
  const shared = project('shared');
  appendFileSync(join(partial.path, '.git/config'), '[remote "private"]\npromisor = true\n');
  put(join(shared.path, '.git/objects/info/alternates'), join(partial.path, '.git/objects') + '\n');
  for (const result of run(partial.spec, shared.spec).repositories) {
    incomplete(result);
    assert.equal(result.head, null);
    assert.equal(result.worktree, null);
  }
});

test('local hooks, fsmonitor, clean filters and includes cannot run during coverage', (t) => {
  const { root, project, run } = fixture(t);
  const { path, spec } = project();
  const marker = join(root, 'private-invoked');
  const hook = join(root, 'private-hook');
  put(hook, '#!/bin/sh\necho invoked > "' + marker + '"\n', { mode: 0o700 });
  symlinkSync(hook, join(root, 'post-index-change'));
  const config = join(path, '.git/config');
  appendFileSync(config, '[core]\nhooksPath = ' + root + '\nfsmonitor = ' + hook + '\n');
  put(join(path, 'private-file'), 'private change in worktree');
  const [safe] = run(spec).repositories;
  assert.deepEqual(safe.worktree, { ...clean, unstaged: 1 });
  put(join(path, '.gitattributes'), '* filter=private\n');
  appendFileSync(config, '[filter "private"]\nclean = ' + hook + '\n');
  const [unsafe] = run(spec).repositories;
  incomplete(unsafe);
  assert.equal(unsafe.worktree, null);
  appendFileSync(config, '[include]\npath = private-file\n');
  incomplete(run(spec).repositories[0]);
  assert.ok(!existsSync(marker));
});

test('split index remains untouched and an excessive status cannot hide local changes', (t) => {
  const { project, run } = fixture(t);
  const split = project();
  split.git('update-index', '--split-index');
  const dir = join(split.path, '.git');
  const shared = join(dir, readdirSync(dir).find((f) => f.startsWith('sharedindex.')));
  const before = statSync(shared).mtimeMs;
  const [result] = run(split.spec).repositories;
  incomplete(result);
  assert.equal(result.worktree, null);
  assert.equal(statSync(shared).mtimeMs, before);
  const big = project('large');
  const row = '100644 ' + big.git('rev-parse', 'HEAD:private-file') + '\tprivate-' + 'x'.repeat(220);
  const contents = Array.from({ length: 4600 }, (_, i) => row + i + '\0').join('');
  big.command(['update-index', '-z', '--index-info'], contents);
  const [huge] = run(big.spec).repositories;
  incomplete(huge);
  assert.equal(huge.worktree, null);
});

test('changing branch even at the same SHA, or moving HEAD during status, discards a mixed snapshot', (t) => {
  const { project, run } = fixture(t);
  const { path, git, commit, spec } = project();
  const head = commit('private advance');
  git('branch', 'private-switch', head);
  const original = childProcess.spawnSync;
  let next;
  const mock = t.mock.method(childProcess, 'spawnSync', (command, args, options) => {
    const result = original(command, args, options);
    if (args.includes('status')) put(join(path, '.git/HEAD'), next + '\n');
    return result;
  });
  syncBuiltinESMExports();
  t.after(() => {
    mock.mock.restore();
    syncBuiltinESMExports();
  });
  for (next of ['ref: refs/heads/private-switch', spec.base]) {
    const [result] = run(spec).repositories;
    incomplete(result);
    assert.equal(result.head, null);
    assert.deepEqual(result.commits, []);
    assert.equal(result.worktree, null);
  }
});
