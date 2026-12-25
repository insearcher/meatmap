import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readNote } from '../skills/meatmap/scripts/core/graph.mjs';
import { compile } from '../skills/meatmap/scripts/core/model.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const cli = join(root, 'tests/helper-cli.mjs');
const helper = join(root, 'skills/meatmap/scripts');
const read = (file) => readFileSync(file, 'utf8');
const frames = (file) => JSON.parse(read(file).split('id="graph-data">')[1].split('</script>')[0]).frames;

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'mm-projects-'));
  t.after(() => rmSync(dir, { recursive: true }));
  const notes = join(dir, 'notes'), project = join(dir, 'private-project-folder');
  const out = join(dir, 'current.html'), config = join(dir, 'links.json');
  const env = {
    PATH: process.env.PATH, HOME: dir, BB_THREAD_STORAGE: dir,
    GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
  };
  const git = (cwd, ...args) => execFileSync('git', [
    '-c', 'user.name=HiddenAuthor', '-c', 'user.email=private@example.invalid',
    '-c', 'core.hooksPath=/dev/null', ...args,
  ], { cwd, env, encoding: 'utf8' }).trim();
  function commit(folder, file, text) {
    writeFileSync(join(folder, file), text);
    git(folder, 'add', '--', file);
    git(folder, 'commit', '-qm', 'Private commit subject');
    return git(folder, 'rev-parse', 'HEAD');
  }
  for (const folder of [notes, project]) {
    mkdirSync(folder);
    git(folder, 'init', '-q');
  }
  const report = '# Stable report\nA conclusion.';
  const revision = readNote('report.md', report).revision;
  commit(notes, 'report.md', report);
  commit(notes, 'followup.md', '---\nuses: report@' + revision + '\n---\n# Follow-up');
  const base = commit(project, 'private-path', 'secret zero');
  const sha = commit(project, 'private-path', 'secret one');
  const save = (links = []) => writeFileSync(config, JSON.stringify({
    version: 1, repositories: [{ name: 'engine', path: './private-project-folder', base, links }],
  }));
  save();
  const run = (bin, ...args) => spawnSync(process.execPath, [bin, ...args], {
    cwd: notes, env, encoding: 'utf8',
  });
  return { dir, notes, project, config, out, save, run, git, sha, commit, env };
}

test('project Git is opt-in, independent from note revisions and refreshed on every build', (t) => {
  const { notes, config, out, project, run, save, sha, commit, git } = fixture(t);
  const render = (...args) => {
    const r = run(cli, 'render', notes, out, '--history', '2', ...args);
    assert.equal(r.status, 0, r.stderr);
    return frames(out);
  };
  const before = render();
  assert.ok(before.every((f) => !('git' in f)));
  const check = () => run(cli, 'check', notes, '--git', config, '--json');
  assert.equal(check().status, 2);
  const pending = render('--git', config);
  assert.equal(pending.length, 2);
  assert.ok(!('git' in pending[0]));
  assert.deepEqual(pending[1].git.repositories[0].commits, [{ sha, nodes: [] }]);
  save([{ sha, nodes: ['report'] }]);
  const linked = render('--git', config);
  const { git: coverage, ...unchanged } = linked[1];
  assert.deepEqual(unchanged, before[1]);
  assert.equal(coverage.repositories[0].complete, true);
  assert.ok(compile(linked[1]).term.get('report').includes(sha));
  assert.ok(!compile(linked[1]).term.get('followup').includes(sha));
  assert.equal(check().status, 0);
  const local = join(project, 'sensitive-filename');
  writeFileSync(local, 'private unfinished content');
  const status = check();
  assert.equal(status.status, 0);
  assert.equal(JSON.parse(status.stdout).git.repositories[0].worktree.untracked, 1);
  const head = commit(project, 'private-path', 'secret two');
  const next = render('--git', config).at(-1);
  assert.deepEqual(next.git.repositories[0].commits, [
    { sha: head, nodes: [] }, { sha, nodes: ['report'] },
  ]);
  assert.equal(check().status, 2);
  assert.equal(next.nodes.find((n) => n.id === 'followup').freshness, 'current');
  assert.equal(git(notes, 'status', '--porcelain'), '');
  assert.equal(git(project, 'status', '--porcelain'), '?? sensitive-filename');
  const payload = JSON.stringify(next.git) + status.stdout + run(cli, 'check', notes, '--git', config).stdout;
  assert.doesNotMatch(payload, /private-path|private-project-folder|HiddenAuthor|Private commit subject|sensitive-filename|secret two/i);
});

test('the BB helper and the CLI agree about links and do not give missing repositories a clean bill', (t) => {
  const { dir, notes, config, project, sha, run, save } = fixture(t);
  save([{ sha, nodes: ['followup', 'report'] }]);
  function build(name, cmd, ...args) {
    const r = run(cmd, ...args, notes, '--name', name, '--git', config);
    assert.equal(r.status, 0, r.stderr);
    const [frame] = frames(join(dir, 'reports', 'meatmap-' + name + '.html'));
    return frame.git.repositories;
  }
  const expected = build('cli', cli, 'bb');
  assert.deepEqual(build('skill', join(helper, 'make.mjs')), expected);
  const args = ['check', notes, '--git', config, '--json'];
  const ok = run(join(helper, 'notes.mjs'), ...args);
  assert.equal(ok.status, 0, ok.stderr);
  assert.deepEqual(JSON.parse(ok.stdout).git.repositories, expected);
  rmSync(project, { recursive: true });
  const missing = run(cli, ...args);
  assert.equal(missing.status, 2, missing.stderr);
  assert.equal(JSON.parse(missing.stdout).git.repositories[0].complete, false);
  assert.equal(build('incomplete', cli, 'bb')[0].complete, false);
  assert.equal(run(cli, 'site', config, join(dir, 'public'), '--git', config).status, 1);
});

test('direct model compilation validates and bounds Git terms before indexing a supplied frame', (t) => {
  const { notes, config, out, run, sha, save } = fixture(t);
  save([{ sha, nodes: ['report'] }]);
  assert.equal(run(cli, 'render', notes, out, '--git', config).status, 0);
  const [frame] = frames(out);
  const [repo] = frame.git.repositories;
  const expand = (props) => compile({
    ...frame, git: { ...frame.git, repositories: [{ ...repo, ...props }] },
  });
  const plain = compile({ ...frame, git: undefined }).term.get('report');
  const many = Array(10000).fill('report');
  for (const props of [
    { name: 'x'.repeat(10000) },
    { commits: [{ sha, nodes: many }] },
    { commits: [{ sha: 'x'.repeat(10000), nodes: ['report'] }] },
    { commits: [{ sha, nodes: ['report', 'missing'] }] },
    { commits: [{ sha, nodes: ['report', 'report'] }] },
    { commits: [null, { sha, nodes: {} }] },
  ]) {
    const model = expand(props);
    assert.equal(model.term.get('report'), plain);
    assert.ok(model.git.missing || !model.git.repositories[0].complete);
  }
  const commits = Array.from({ length: 201 }, (_, i) => ({
    sha: i.toString(16).padStart(40, '0'), nodes: ['report'],
  }));
  const bounded = expand({ commits, head: commits[0].sha });
  assert.equal(bounded.git.repositories[0].commits.length, 200);
  assert.equal(bounded.git.repositories[0].complete, false);
  assert.ok(!bounded.term.get('report').includes(commits[200].sha));
  assert.equal(repo.commits.length, 1);
});

test('foreground polling refreshes after a project commit or note edit and preserves the last good file', async (t) => {
  const { dir, notes, project, config, out, commit, run, env } = fixture(t);
  const args = ['render', notes, out, '--history', '5', '--git', config, '--watch'];
  for (const bad of ['0', '1', 'NaN', '3601'])
    assert.equal(run(cli, ...args, bad).status, 1);
  const child = spawn(process.execPath, [cli, ...args, '2'], { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] });
  const exit = once(child, 'exit');
  let log = '', errors = '';
  child.stdout.on('data', (buf) => { log += buf; });
  child.stderr.on('data', (buf) => { errors += buf; });
  async function until(fn) {
    const end = Date.now() + 12000;
    while (!fn()) {
      if (Date.now() > end || child.exitCode !== null) assert.fail('Unexpected watch state: ' + errors);
      await delay(50);
    }
  }
  try {
    const writes = () => log.split('snapshots').length - 1;
    await until(() => writes() >= 1);
    const original = read(out);
    await delay(2450);
    assert.equal(writes(), 1);
    assert.ok(original === read(out), 'an unchanged poll must not rewrite the file');
    const head = commit(project, 'private-path', 'next project change');
    await until(() => writes() >= 2);
    assert.equal(frames(out).at(-1).git.repositories[0].head, head);
    const noteSha = commit(notes, 'new.md', '# New work');
    await until(() => writes() >= 3);
    assert.equal(frames(out).at(-1).sha, noteSha);
    const good = read(out);
    writeFileSync(config, '{');
    await until(() => child.exitCode !== null);
    assert.equal(child.exitCode, 1);
    assert.ok(good === read(out));
  } finally {
    if (child.exitCode === null) child.kill();
    await exit;
  }
});
