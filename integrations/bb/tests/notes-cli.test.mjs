import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync as put,
  readFileSync as read,
  symlinkSync,
  linkSync,
  statSync,
  rmSync,
  readdirSync,
} from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnSync, execFileSync } from 'node:child_process';
import { review } from '../skills/meatmap/scripts/cli/edit.mjs';
import { history, series, readDirectory } from '../skills/meatmap/scripts/adapters/notes.mjs';
import { render, project, saveHtml } from '../skills/meatmap/scripts/cli/present.mjs';
import { marketNotes, replay } from './market-fixture.mjs';
import { compile } from '../skills/meatmap/scripts/core/model.mjs';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
function tmp(t) {
  const folder = mkdtempSync(join(tmpdir(), 'map-spec-'));
  t.after(() => rmSync(folder, { recursive: true }));
  return folder;
}
const run = (...args) => spawnSync(process.execPath, [join(root, 'tests/helper-cli.mjs'), ...args], { encoding: 'utf8' });
const payload = (html) => JSON.parse(html.split('id="graph-data">')[1].split('</script>')[0]);
test('each revision of a story names the notes that need review and who reviews them', () => {
  const { snapshots, data } = replay();
  assert.equal(snapshots.length, 5);
  assert.deepEqual(
    snapshots.map((s) => s.graph.queue.map((q) => q.id)),
    [[], ['plan'], ['decision'], ['shots'], []],
  );
  assert.deepEqual(
    snapshots.map((s) => s.graph.blocked),
    [[], ['decision', 'shots'], ['shots'], [], []],
  );
  assert.deepEqual(
    snapshots.map((s) => s.graph.gaps),
    [[], [], [], [], []],
  );
  const mine = compile({ ...data.frames[2], person: 'You' }),
    other = compile({ ...data.frames[2], person: 'Anna' });
  assert.deepEqual(
    mine.stateLists.me.map((n) => n.id),
    ['decision'],
  );
  assert.deepEqual(
    other.stateLists.me.map((n) => n.id),
    ['rights'],
  );
  assert.equal(mine.lookup.get('decision').state, 'done');
  assert.ok(mine.term.get('decision').includes('chat 3'));
  assert.equal(mine.stateLists.review.length, 1);
});
test('check, render, guarded review and recheck in an isolated folder', (t) => {
  const folder = tmp(t),
    out = join(folder, 'view.html');
  put(join(folder, 'a.md'), '# Time\nmorning');
  put(join(folder, 'b.md'), '---\nkind: decision\nuses: a\nstate: done\nsource: q1\n---\n# Leave in the morning\n');
  const initial = run('check', folder, '--json');
  assert.equal(initial.status, 2);
  const q = JSON.parse(initial.stdout).queue[0];
  assert.equal(q.reviewer, 'person');
  assert.equal(run('render', folder, out).status, 0);
  assert.equal(payload(read(out, 'utf8')).frames.length, 1);
  assert.equal(run('review', folder, 'b', '--expect', q.ticket).status, 1);
  assert.equal(run('review', folder, 'b', '--expect', q.ticket, '--evidence', 'q2').status, 0);
  assert.equal(run('review', folder, 'b', '--expect', q.ticket, '--evidence', 'q3').status, 1);
  assert.equal(run('check', folder).status, 0);
  assert.equal(run('render', folder, out, '--title', 'One project').status, 0);
  const frame = payload(read(out, 'utf8')).frames[0];
  assert.equal(frame.title, 'One project');
  assert.equal(frame.nodes.find((n) => n.id === 'b').checked, 'q2');
  assert.equal(statSync(out).mode & 0o077, 0);
});
test('unrelated outputs, hard links and symlinks are refused', (t) => {
  const dir = tmp(t),
    out = join(dir, 'other.html');
  put(out, 'an existing user file');
  assert.throws(() => saveHtml(out, 'new'), /overwrite/);
  assert.equal(read(out, 'utf8'), 'an existing user file');
  assert.throws(() => saveHtml(join(root, 'skills/meatmap/scripts/viewer.html'), 'new'), /separate/);
  assert.throws(() => saveHtml(join(dir, 'abc.md'), 'new'), /separate/);
  symlinkSync(out, join(dir, 'link.html'));
  assert.throws(() => saveHtml(join(dir, 'link.html'), 'bad'), /overwrite/);
  linkSync(out, join(dir, 'hard.html'));
  assert.throws(() => saveHtml(join(dir, 'hard.html'), 'bad'), /overwrite/);
  symlinkSync(out, join(dir, 'a.md'));
  assert.throws(() => readDirectory(dir), /regular note/);
});

test('ordinary snapshots lead with the current step, its owner or the reason for a pause', (t) => {
  const dir = tmp(t);
  const path = join(dir, 'work.html');
  const snapshot = (...flags) => {
    const result = run('render', dir, path, ...flags);
    assert.equal(result.status, 0, result.stderr);
    return payload(read(path, 'utf8')).frames[0];
  };
  const brief = () => snapshot().caption;
  const active = () => compile(snapshot()).stateLists.active.map((n) => n.id);
  const goal = join(dir, 'goal.md'), step = join(dir, 'export.md');
  put(goal, '---\nkind: goal\n---\n# Make a reader');
  assert.deepEqual(active(), []);
  put(step, '---\nkind: task\nby: Builder\nrefs: goal\n---\n# Export the page\nPrivate notes');
  assert.deepEqual(active(), ['export']);
  assert.deepEqual(brief(), {
    title: 'Export the page', summary: 'In progress · Builder', focus: 'export', action: 'Go to step',
  });
  put(step, '---\nkind: task\nstate: them\nneeds: Design\n---\n# Review layout');
  assert.equal(brief().summary, 'Awaiting reply · Design');
  put(step, '---\nkind: task\nstate: pause\nreason: Wait for an image\n---\n# Layout');
  assert.match(brief().summary, /Wait for an image/);
  put(goal, '---\nkind: goal\nstate: pause\nreason: Resume after feedback\n---\n# Make a reader');
  assert.deepEqual(brief(), {
    title: 'Paused', summary: 'Resume after feedback', focus: 'goal', action: 'Go to goal',
  });
  put(goal, '---\nkind: goal\nstate: them\nneeds: Studio\nreason: Awaiting assets\n---\n# Make a reader');
  assert.equal(brief().summary, 'Studio · Awaiting assets');
  put(goal, '---\nkind: goal\n---\n# Make a reader');
  put(step, '---\nkind: result\nstate: done\nby: Builder\n---\n# Offline reader');
  const result = brief();
  assert.equal(result.focus, 'export');
  assert.equal(result.title, 'Offline reader');
  put(goal, '---\nkind: goal\nstate: cancel\nreason: Withdrawn by owner\n---\n# Make a reader');
  assert.deepEqual(brief(), {
    title: 'Goal cancelled', summary: 'Withdrawn by owner', focus: 'goal', action: 'Go to goal',
  });
  put(goal, '---\nkind: result\nstate: done\n---\n# Mobile view');
  assert.equal(brief().summary, 'Completed reports · 2');
  put(goal, '---\nkind: goal\n---\n# First project');
  put(step, '---\nkind: goal\n---\n# Second project');
  assert.equal(brief().summary, 'In progress · 2');
  assert.deepEqual(active(), ['export', 'goal']);
  put(goal, '---\nkind: task\nstate: cancel\n---\n# Deferred job');
  put(step, '---\nkind: idea\n---\n# Suggestion');
  assert.match(brief().summary, /Cancelled · 1 .*Ideas · 1/);
});

test('parallel work has no arbitrary winner, and a brief cannot hide questions, changes or gaps', (t) => {
  const dir = tmp(t);
  const out = join(dir, 'view.html');
  const brief = (...flags) => {
    assert.equal(run('render', dir, out, ...flags).status, 0);
    return payload(read(out, 'utf8')).frames[0].caption;
  };
  put(join(dir, 'alpha.md'), '---\nkind: task\n---\n# First branch');
  put(join(dir, 'beta.md'), '---\nkind: task\n---\n# Second branch');
  put(join(dir, 'goal.md'), '---\nkind: goal\n---\n# Overall goal');
  const work = brief();
  assert.equal(work.focus, undefined);
  assert.equal(work.filter, 'active');
  assert.match(work.summary, /In progress · 2/);
  const extra = join(dir, 'extra.md');
  for (const meta of [
    'kind: question\nstate: me\nask: Approve?',
    'uses: alpha',
    'uses: missing',
    'refs: missing',
  ]) {
    put(extra, '---\n' + meta + '\n---\n# Follow-up');
    assert.equal(brief(), undefined);
  }
  put(extra, '---\nkind: idea\n---\n# Follow-up');
  const audit = join(dir, 'inputs.txt');
  put(audit, 'lost/1\n');
  assert.equal(brief('--audit', audit), undefined);
  put(join(dir, 'inbox.txt'), 'lost/1 task\n');
  assert.equal(brief(), undefined);
});
test('read only direct Markdown files, skip internals, reject binary and oversized inputs', (t) => {
  const d = tmp(t),
    f = join(d, 'valid.md');
  put(f, '# Good');
  put(join(d, '.secret.md'), 'ignored');
  put(join(d, 'secret.txt'), 'ignored');
  mkdirSync(join(d, 'sub'));
  put(join(d, 'sub', 'secret.md'), 'ignored');
  assert.equal(readDirectory(d).files.size, 1);
  put(f, Buffer.from([0xc3, 0x28]));
  assert.throws(() => readDirectory(d));
  put(f, Buffer.alloc(512 * 1024 + 1));
  assert.throws(() => readDirectory(d), /too large/);
});
test('review does not remove another writer’s lock or write on refusal', (t) => {
  const d = tmp(t);
  put(join(d, 'a.md'), '# A');
  const file = join(d, 'b.md'),
    body = '---\nuses: a\n---\n# B';
  put(file, body);
  const q = readDirectory(d).graph.queue[0];
  assert.throws(() => review(d, 'b', 'wrong'), /stale/);
  assert.deepEqual(readdirSync(d).sort(), ['a.md', 'b.md']);
  put(join(d, '.session-map.lock'), 'someone');
  assert.throws(() => review(d, 'b', q.ticket), /EEXIST/);
  assert.equal(read(join(d, '.session-map.lock'), 'utf8'), 'someone');
  assert.equal(read(file, 'utf8'), body);
});
test('a document cannot break out of the embedded JSON', (t) => {
  const d = tmp(t);
  const weird =
    '</script><script>window.pwned=1</script>\n<link rel=stylesheet href="https://invalid.invalid/">\n$& $1';
  put(join(d, 'a.md'), '# A\n' + weird);
  const model = project(series(d));
  const doc = render(model);
  assert.ok(!doc.includes(weird));
  assert.deepEqual(payload(doc), JSON.parse(JSON.stringify(model)));
  const template = read(join(root, 'skills/meatmap/scripts/viewer.html'), 'utf8');
  assert.equal((doc.match(/<\/script>/gi) || []).length, (template.match(/<\/script>/gi) || []).length);
  assert.ok(!doc.includes('<script>window.pwned'));
  assert.throws(() => render(model, 'plain'), /invalid viewer/);
});
test('git in root and subdirectory includes only the selected directory; working copy is last', (t) => {
  const d = tmp(t),
    sub = join(d, 'my notes');
  mkdirSync(sub);
  const env = { PATH: process.env.PATH, HOME: d, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
  const git = (...args) =>
    execFileSync(
      'git',
      [
        '-c',
        'user.name=Example',
        '-c',
        'user.email=test@example.invalid',
        '-c',
        'core.hooksPath=/dev/null',
        '-c',
        'commit.gpgSign=false',
        ...args,
      ],
      { cwd: d, env, stdio: 'pipe' },
    );
  git('init', '-q', '-b', 'main', '--template=');
  put(join(d, 'root.md'), '# root');
  const f = join(sub, 'test.md');
  put(f, '# First\nREMOVED-FIRST-EDITION');
  git('add', '--', 'root.md', 'my notes');
  git('commit', '-qm', 'initial');
  put(f, '# Second');
  git('add', '--', 'my notes');
  git('commit', '-qm', 'second');
  put(f, '# Third');
  assert.equal(series(d, 2).at(-1).files.size, 1);
  const replay = series(sub, 2);
  assert.deepEqual(
    replay.map((s) => s.graph.nodes[0].title),
    ['First', 'Second', 'Third'],
  );
  assert.ok(!render(project(series(sub))).includes('REMOVED-FIRST-EDITION'));
  assert.equal(history(sub, 1).length, 1);
  assert.throws(() => history(sub, 34), /history/);
  assert.deepEqual(readdirSync(sub), ['test.md']);
});
test('invalid requests never create a new output file', (t) => {
  const dir = tmp(t),
    out = join(dir, 'v.html');
  put(join(dir, 'a.md'), '# Hello');
  for (const args of [
    ['--history', '0'],
    ['--history', 'NaN'],
    ['--history', '31'],
    ['--revert'],
    ['--title'],
    ['--title', 'A', '--title', 'B'],
  ])
    assert.equal(run('render', dir, out, ...args).status, 1);
  assert.equal(run('check', dir, '--json', '--extra').status, 1);
  assert.deepEqual(readdirSync(dir), ['a.md']);
});

test('full chain follows cause and effect, excludes peers and context links', async (t) => {
  const { lineage } = await import('../skills/meatmap/scripts/core/model.mjs');
  const m = compile(project(series(marketNotes(t))).frames[0]);
  const source = m.lookup.get('site'),
    rights = m.lookup.get('rights');
  m.adjacent.get('site').push({ peer: rights, out: true, type: 'uses' });
  m.adjacent.get('decision').push({ peer: rights, out: true, type: 'refs' });
  m.adjacent.get('site').push({ peer: source, out: false, type: 'refs' });
  const { before, after, all } = lineage(m, 'decision');
  assert.deepEqual(
    before.map((n) => n.id),
    ['site', 'plan'],
  );
  assert.deepEqual(
    after.map((n) => n.id),
    ['shots'],
  );
  assert.equal(all.length, 4);
  assert.deepEqual(lineage(m, 'removed').all, []);
});

test('short paths stay horizontal and keep the same coordinates on narrow canvases', (t) => {
  const example = project(series(marketNotes(t))).frames[0];
  const points = new Map(example.nodes.map((n) => [n.id, [n.x, n.y]]));
  assert.equal(new Set([...points.values()].map(String)).size, 6);
  assert.equal(new Set(example.nodes.map((n) => n.y)).size, 2);
  for (const n of example.nodes) assert.deepEqual(n.compact, points.get(n.id));
  for (const e of example.edges) {
    const [x, y] = points.get(e.from), [x2, y2] = points.get(e.to);
    assert.ok(x2 > x);
    assert.equal(y2, y);
    assert.equal(e.ports, 'rl');
  }
});
test('branches, cycles in refs and isolated notes get distinct slots', (t) => {
  for (const edges of [
    ['uses: root', 'uses: root'],
    ['refs: other', 'refs: next'],
    ['kind: goal', 'kind: result'],
  ]) {
    const d = tmp(t);
    put(join(d, 'root.md'), '# Top');
    put(join(d, 'next.md'), '---\n' + edges[0] + '\n---\n# Next');
    put(join(d, 'other.md'), '---\n' + edges[1] + '\n---\n# Other');
    const { nodes } = project(series(d)).frames[0];
    assert.equal(new Set(nodes.map((n) => [n.x, n.y].join(','))).size, 3);
  }
});

test('the same original decision can survive a source revision without reapproval', () => {
  const { data } = replay(),
    [before, changed, rechecked] = data.alternative.frames;
  const node = (s, id) => s.nodes.find((n) => n.id === id);
  assert.equal(before.sha, data.frames[0].sha);
  assert.notEqual(node(before, 'site').revision, node(changed, 'site').revision);
  assert.equal(node(changed, 'plan').reviewer, 'agent');
  assert.equal(node(changed, 'decision').freshness, 'blocked');
  assert.equal(node(rechecked, 'plan').revision, node(before, 'plan').revision);
  assert.equal(node(rechecked, 'plan').checked, 'demo/plan#8');
  assert.equal(node(rechecked, 'decision').freshness, 'current');
  assert.equal(node(rechecked, 'shots').freshness, 'current');
  assert.deepEqual(compile({ ...rechecked, person: 'You' }).stateLists.me, []);
  assert.equal(compile({ ...rechecked, person: 'Anna' }).stateLists.me.length, 1);
});
