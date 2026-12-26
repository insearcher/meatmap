import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const skill = fileURLToPath(new URL('../skills/meatmap/', import.meta.url));
const python = (() => {
  try { execFileSync('python3', ['-IB', '-c', 'import yaml'], { stdio: 'ignore' }); return true; } catch { return false; }
})();
const options = { skip: python ? false : 'needs Python 3 with PyYAML' };

function workspace(t) {
  const dir = mkdtempSync(join(tmpdir(), 'okf base '));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  // An installed skill has no parent project.
  cpSync(skill, join(dir, 'skill'), { recursive: true });
  const base = join(dir, 'cafe');
  const run = (...args) => spawnSync('python3', ['-IB', join(dir, 'skill/scripts/okf.py'), ...args], { encoding: 'utf8', cwd: dir });
  const check = status => {
    const r = run('check', base, '--json');
    assert.equal(r.status, status, r.stderr + r.stdout);
    return status === 1 ? r.stderr : JSON.parse(r.stdout);
  };
  const start = run('init', base, '--title', 'Cafe', '--goal', 'How can we shorten the lunch queue?', '--by', 'Coordinator');
  assert.equal(start.status, 0, start.stderr);
  return { base, run, check, write: (name, text) => writeFileSync(join(base, 'wiki', name), text) };
}

test('a new base is valid, asks for goals and refuses a used folder', options, t => {
  const { base, run, check } = workspace(t);
  const first = check(0);
  assert.deepEqual([first.pages, first.topics, first.goals, first.findings], [2, 0, 0, []]);
  assert.match(first.notes.join('\n'), /No goals yet[\s\S]*Not a Git repository/);
  assert.equal(run('init', base, '--title', 'Cafe', '--goal', 'Again').status, 1);
});

test('the pages from the instructions build a map with a folded topic', options, t => {
  const { base, check, write } = workspace(t);
  const [event, topic] = [...readFileSync(join(skill, 'references/okf.md'), 'utf8').matchAll(/```md\n([\s\S]*?)```/g)].map(m => m[1]);
  write('events/2026-03-02-speed.md', event);
  write('events/2026-03-01-trial.md', event.replace(/x-evidence:\n.*\n/, '').replaceAll('speed', 'trial')
    .replace('2026-03-02T14:20:00Z', '2026-03-01T09:00:00Z').replace('"report"', '"task"'));
  write('index.md', readFileSync(join(base, 'wiki/index.md'), 'utf8') + '* [Shorter menu](topics/menu.md) - Whether to run a lunch trial.\n');
  // Without its page the topic is missing, so the map cannot be built.
  assert.match(check(1), /missing index target topics\/menu\.md/);
  write('topics/menu.md', topic);
  const built = check(0);
  assert.deepEqual([built.pages, built.topics, built.findings], [5, 1, []]);
});

test('the check names a stale topic, a missing topic, a wrong file name and a BB address in the text', options, t => {
  const { base, check, write } = workspace(t);
  const event = (id, at, parent, text = 'Text.') => `---\ntype: report\ntitle: ${id}\nx-id: ${id}\n${parent}generated: {by: shop, at: "${at}"}\n---\n# ${id}\n\n${text}\n`;
  write('events/2099-01-01-late.md', event('late', '2099-01-01T00:00:00Z', 'x-nsz-parent: start\n'));
  write('events/2026-03-01-alone.md', event('alone', '2026-03-02T00:00:00Z', '', 'See @thread:thr_example.'));
  write('events/2026-03-03-spring.md', event('spring', 'spring', 'x-nsz-parent: start\n'));
  const found = check(2).findings.join('\n');
  assert.match(found, /bring topics\/start\.md up to date, then x-through\. Newer events: 1, latest events\/2099-01-01-late\.md/);
  assert.match(found, /event without a topic in x-nsz-parent: events\/2026-03-01-alone\.md/);
  assert.match(found, /name the event DATE-<x-id>\.md after generated\.at: events\/2026-03-01-alone\.md/);
  assert.match(found, /move the BB address from the text to x-materials: events\/2026-03-01-alone\.md/);
  assert.match(found, /write the time as .*: events\/2026-03-03-spring\.md/);
  assert.ok(!existsSync(join(base, 'project')));
});
