import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { cpSync, mkdtempSync, writeFileSync, readFileSync, mkdirSync, rmSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { JSDOM } from 'jsdom';
import { frameHtml } from '../frame.ts';
import { extract, sources } from '../snapshot.ts';

test('bundled helper works outside the project with no packages or global CLI', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'thread-reader-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const notes = join(dir, 'notes');
  mkdirSync(notes);
  const content = '---\nid: report\nsource: @thread:thr_example#msg=34\n---\n# A report\n\nRead only.';
  writeFileSync(join(notes, 'report.md'), content);
  const run = spawnSync(
    process.execPath,
    [join(process.cwd(), 'skills/meatmap/scripts/make.mjs'), notes, '--name', 'proof'],
    { cwd: dir, env: { BB_THREAD_STORAGE: dir }, encoding: 'utf8' },
  );
  assert.equal(run.status, 0, run.stderr);
  const file = readFileSync(join(dir, 'reports/meatmap-proof.html'), 'utf8');
  const snapshot = extract(file);
  assert.deepEqual([...sources(snapshot)], ['@thread:thr_example#msg=34']);
  assert.equal(readFileSync(join(notes, 'report.md'), 'utf8'), content);
  assert.match(run.stdout, /bb meatmap show --name proof/);
});

// An installed skill gets its own directory, without the parent project or its CLI.
function isolatedSkill(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'mm-session-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const scripts = join(dir, 'skill', 'scripts');
  cpSync(join(process.cwd(), 'skills/meatmap/scripts'), scripts, { recursive: true });
  const notes = join(dir, 'notes');
  mkdirSync(notes);
  const env = {
    PATH: process.env.PATH,
    HOME: dir,
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_NOSYSTEM: '1',
    BB_THREAD_STORAGE: dir,
  };
  const run = (script: string, args: string[], input?: string) =>
    spawnSync(process.execPath, [join(scripts, script + '.mjs'), ...args], {
      cwd: dir, env, input, encoding: 'utf8',
    });
  return {
    put: (name: string, text: string) => writeFileSync(join(notes, name), text),
    read: (name: string) => readFileSync(join(notes, name), 'utf8'),
    check: () => run('notes', ['check', notes, '--json']),
    audit: (input: string) => run('notes', ['audit', notes, '--json'], input),
    review: (id: string, ticket: string, ...args: string[]) =>
      run('notes', ['review', notes, id, '--expect', ticket, ...args]),
    make: (...args: string[]) => run('make', [notes, '--name', 'work', ...args]),
    snapshot: () => extract(readFileSync(join(dir, 'reports/meatmap-work.html'), 'utf8')),
    git: (...args: string[]) => execFileSync('git', [
      '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid',
      '-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args,
    ], { cwd: notes, env, stdio: 'pipe' }),
  };
}

// Execute the bundled reader with synthetic data, never the incoming report.
function reader(t: TestContext, snapshot: string) {
  const dom = new JSDOM(frameHtml(snapshot), {
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    beforeParse(w) {
      Object.assign(w, {
        ResizeObserver: class { observe() {} unobserve() {} disconnect() {} },
        matchMedia: () => ({ matches: true }),
      });
    },
  });
  t.after(() => dom.window.close());
  const doc = dom.window.document;
  const find = (selector: string) => t.waitFor(() => {
    const el = doc.querySelector<HTMLElement>(selector);
    assert.ok(el, selector);
    return el;
  });
  const click = async (selector: string) => (await find(selector)).click();
  const text = async (selector: string) => (await find(selector)).textContent.trim();
  const rows = () => [...doc.querySelectorAll('[data-result]')].map((el) => el.getAttribute('data-result'));
  return { find, click, text, rows };
}

test('the BB brief opens exactly the active branches of the selected snapshot', async (t) => {
  const s = isolatedSkill(t);
  s.git('init', '-q', '--template=', '-b', 'main');
  const save = (name: string) => {
    s.git('add', '.');
    s.git('commit', '-qm', name);
  };
  const tasks = ['alpha', 'beta', 'delta', 'gamma'];
  const addTask = (id: string) =>
    s.put(id + '.md', '---\nkind: task\nrefs: goal\ntrack: ' + id + '\n---\n# Task ' + id + '\nBody ' + id);
  s.put('goal.md', '---\nkind: goal\n---\n# Overall goal');
  save('goal only');
  addTask(tasks[0]);
  save('one task');
  tasks.slice(1).forEach(addTask);
  save('parallel tasks');
  s.put('ask.md', '---\nkind: question\nstate: me\nask: Proceed?\n---\n# Approval');
  const run = s.make('--history', '3');
  assert.equal(run.status, 0, run.stderr);
  const { find, click, text, rows } = reader(t, s.snapshot());

  assert.equal(await text('.brief h2'), 'Approval');
  await click('.jumpBrief');
  assert.equal(await text('.paperHead h2'), 'Approval');
  await click('[data-step="2"]');
  assert.equal(await text('.brief p'), 'In progress · 4');
  await find('.react-flow__node[data-id="goal"]');
  await click('.moreBox button');
  assert.equal(await text('[data-filter="active"] span:last-of-type'), '4');
  await click('[data-filter="active"]');
  assert.deepEqual(rows(), tasks);
  await click('.closePanel');
  assert.equal(await text('.jumpBrief'), 'Open “In progress”');
  await click('.jumpBrief');
  assert.equal(await text('.filterLead h2'), 'In progress 4');
  assert.deepEqual(rows(), tasks);
  await click('[data-result="delta"]');
  assert.equal(await text('.paperHead h2'), 'Task delta');
  assert.match(await text('.paperContent'), /Body delta/);
  await click('.reader .back');
  assert.deepEqual(rows(), tasks);
  await click('[data-step="1"]');
  assert.deepEqual(rows(), ['alpha']);
  assert.equal(await text('.jumpBrief'), 'Go to step');
  await click('.jumpBrief');
  assert.equal(await text('.paperHead h2'), 'Task alpha');
  await click('[data-step="0"]');
  assert.equal(await text('.jumpBrief'), 'Go to goal');
  assert.equal(await text('.filterLead h2'), 'In progress 0');
  assert.deepEqual(rows(), []);
});

test('a previous BB summary opens the active list across topics, separate from a guided walk', async (t) => {
  const s = isolatedSkill(t);
  s.put('goal.md', '---\nkind: goal\n---\n# Goal');
  for (const id of ['a', 'b']) s.put(id + '.md', '---\nkind: task\nrefs: goal\n---\n# Task ' + id);
  s.put('later.md', '---\nkind: task\nstate: pause\n---\n# Later');
  s.put('topics.json', JSON.stringify([
    { id: 'e', tab: 'East', grid: [['goal', 0, 0], ['a', 1, 0]], walk: ['goal', 'a'] },
    { id: 'w', tab: 'West', grid: [['b', 1, 1], ['later', 1, 2]] },
  ]));
  const run = s.make('--topics', 'notes/topics.json', '--title', 'Both teams');
  assert.equal(run.status, 0, run.stderr);
  const data = JSON.parse(s.snapshot());
  const [frame] = data.frames;
  const summary = 'In progress · 2 / Paused · 1';
  frame.caption = { title: 'Open steps', summary };
  data.frames.push({ ...frame, caption: { title: 'Custom caption', summary } });
  const { find, click, text, rows } = reader(t, JSON.stringify(data));
  assert.equal(await text('.storyName strong'), 'Both teams');
  assert.equal(await text('.brief p'), summary);
  await click('[data-group="e"]');
  await click('.jumpBrief');
  assert.equal(await text('.filterLead h2'), 'In progress 2');
  assert.deepEqual(rows(), ['a', 'b']);
  await click('.jumpBrief');
  assert.deepEqual(rows(), ['a', 'b']);
  await click('[data-step="1"]');
  assert.equal(await text('.brief h2'), 'Custom caption');
  assert.equal((await find('.brief')).querySelector('.jumpBrief'), null);
});

test('one handoff can cover part of a request while a late follow-up remains unassigned', (t) => {
  const s = isolatedSkill(t);
  const request = '@thread:thr_main#msg=1';
  const returned = '@thread:thr_main#msg=8';
  const original = '@thread:thr_child#msg=7';
  const followUp = '@thread:thr_child#msg=9';
  const report = '---\nkind: result\nstate: done\nsource: ' + request + ', ' + returned +
    '\nanswer: ' + original + '\n---\n# First report\nPrivate report body';
  s.put('first.md', report);
  s.put('inbox.txt', request + ' first\n' + request + ' second\n');
  const audit = s.audit(request + '\n' + followUp);
  assert.equal(audit.status, 2);
  const a = JSON.parse(audit.stdout);
  assert.deepEqual(a.unseen, [followUp]);
  assert.deepEqual(a.gaps, [{ key: request, id: 'second', issue: 'unassigned' }]);
  assert.doesNotMatch(audit.stdout, /Private report body/);
  const partial = s.make();
  assert.match(partial.stderr, /Some incoming requests are missing/);
  assert.doesNotMatch(partial.stderr, /Check node links and revisions/);
  assert.equal(s.audit('a raw message').status, 1);
  s.put('second.md', '---\nkind: task\nstate: them\nsource: ' + request + '\n---\n# Waiting on a reply');
  s.put('inbox.txt', request + ' first\n' + request + ' second\n' + followUp + ' control\n');
  s.put('control.md', '---\nkind: task\nsource: ' + followUp + '\nrefs: first\n---\n# Separate test');
  assert.equal(s.audit(request + '\n' + followUp).status, 0);
  assert.equal(s.check().status, 0);
  assert.equal(s.make().status, 0);
  assert.deepEqual(sources(s.snapshot()), new Set([request, returned, original, followUp]));
  assert.equal(s.read('first.md'), report);
});

test('a revised result queues its consumer before the owner can reconsider a decision', (t) => {
  const s = isolatedSkill(t);
  s.put('report.md', '# First measurement');
  s.put('plan.md', '---\nuses: report\n---\n# First plan');
  const ticket = (id: string) => {
    const result = s.check();
    assert.equal(result.status, 2);
    const { queue } = JSON.parse(result.stdout);
    assert.equal(queue.length, 1);
    assert.equal(queue[0].id, id);
    return queue[0].ticket;
  };
  assert.equal(s.review('plan', ticket('plan')).status, 0);
  const plan = JSON.parse(s.check().stdout).nodes.find((n: { id: string }) => n.id === 'plan');
  const choice = '---\nkind: decision\nstate: done\nsource: ask/1\nanswer: owner/2\nuses: plan@' +
    plan.revision + '\n---\n# Approved';
  s.put('choice.md', choice);
  assert.equal(s.check().status, 0);
  s.put('report.md', '# Corrected measurement');
  const pending = JSON.parse(s.check().stdout);
  assert.deepEqual(pending.blocked, ['choice']);
  assert.deepEqual(pending.waiting, []);
  const old = ticket('plan');
  s.put('plan.md', s.read('plan.md').replace('First plan', 'Different plan'));
  assert.equal(s.review('plan', old).status, 1);
  assert.equal(s.review('plan', ticket('plan')).status, 0);
  const current = ticket('choice');
  assert.deepEqual(JSON.parse(s.check().stdout).waiting, ['choice']);
  assert.equal(s.review('choice', current).status, 1);
  assert.equal(s.review('choice', current, '--evidence', 'owner/2').status, 1);
  assert.equal(s.read('choice.md'), choice);
  assert.equal(s.review('choice', current, '--evidence', 'owner/3').status, 0);
  const resolved = s.check();
  assert.equal(resolved.status, 0);
  const decision = JSON.parse(resolved.stdout).nodes.find((n: { id: string }) => n.id === 'choice');
  assert.equal(decision.answer, 'owner/2');
  assert.equal(decision.checked, 'owner/3');
  assert.equal(decision.state, 'done');
});

test('history is opt-in and reports the working revision, including its unresolved findings', (t) => {
  const s = isolatedSkill(t);
  s.git('init', '-q', '--template=', '-b', 'main');
  s.put('one.md', '# Earlier version\nOld text only');
  s.git('add', 'one.md');
  s.git('commit', '-qm', 'one');
  s.put('one.md', '# Revised version');
  s.put('two.md', '---\nuses: one\n---\n# Needs review');
  assert.equal(s.make().status, 0);
  const clean = s.snapshot();
  assert.equal(JSON.parse(clean).frames.length, 1);
  assert.doesNotMatch(clean, /Old text only/);
  assert.equal(s.make('--history', '31').status, 1);
  assert.equal(s.snapshot(), clean);
  const run = s.make('--history', '1');
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /2 nodes/);
  assert.match(run.stderr, /Check node links and revisions/);
  assert.doesNotMatch(run.stderr, /Some incoming requests are missing/);
  const data = JSON.parse(s.snapshot());
  assert.equal(data.start, 1);
  assert.equal(data.frames.length, 2);
  assert.equal(data.frames[0].nodes[0].note, 'Old text only');
  assert.equal(data.frames[1].nodes[0].delta, 'edited');
  assert.equal(data.frames[1].nodes[1].delta, 'added');
  assert.equal(data.frames[1].nodes[1].freshness, 'review');
});
