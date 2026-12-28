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

test('labels print the names as a tree from the general to the concrete and mark their form', options, t => {
  const { base, run, check, write } = workspace(t);
  const topic = (id, parent, label) => write(`topics/${id}.md`,
    `---\ntype: synthesis\ntitle: ${id}\nx-id: ${id}\n${parent}x-nsz-short: ${JSON.stringify(label)}\nx-through: "2026-03-01T00:00:00Z"\n---\n# ${id}\n\nText.\n`);
  topic('watch', '', 'Monitoring');
  topic('load', 'x-nsz-parent: watch\n', 'System load');
  topic('beszel', 'x-nsz-parent: load\n', 'Beszel');
  const index = readFileSync(join(base, 'wiki/index.md'), 'utf8');
  write('index.md', index + ['watch', 'load', 'beszel'].map(id => `* [${id}](topics/${id}.md)\n`).join(''));
  const tree = run('labels', base);
  assert.equal(tree.status, 0, tree.stderr);
  assert.match(tree.stdout, /\n( *)Monitoring · topics\/watch\.md\n\1  System load · topics\/load\.md\n\1    Beszel · topics\/beszel\.md\n/);
  // The project question on the first card stays a question.
  assert.match(tree.stdout, / cards · 0 to review/);
  assert.doesNotMatch(check(0).notes.join('\n'), /card names/);

  topic('load', 'x-nsz-parent: watch\n', 'CPU at 8%. When was that?');
  topic('beszel', 'x-nsz-parent: load\n', 'monitoring');
  const { cards, review } = JSON.parse(run('labels', base, '--json').stdout);
  assert.deepEqual(cards.at(-1).path.slice(-3), ['Monitoring', 'CPU at 8%. When was that?', 'monitoring']);
  assert.deepEqual(review.map(x => [x.page, x.review.join()]), [
    ['topics/load.md', 'name the subject and move the question to the article'],
    ['topics/beszel.md', 'tell it apart from topics/watch.md'],
  ]);
  // Names are a matter of judgment, so they never fail the check.
  assert.match(check(0).notes.join('\n'), /2 card names to review/);

  // The same length suits an article but not a card with others below it.
  const long = 'Load on the processor and the memory';
  topic('load', 'x-nsz-parent: watch\n', long);
  topic('beszel', 'x-nsz-parent: load\n', long + ' in Beszel');
  assert.deepEqual(JSON.parse(run('labels', base, '--json').stdout).review.map(x => [x.page, x.review.join()]), [
    ['topics/load.md', 'shorten from 36 to 28 characters'],
  ]);
});

test('an overview is stale when an event is newer two levels below it', options, t => {
  const { base, check, write } = workspace(t);
  const page = (id, parent, through) => `---\ntype: synthesis\ntitle: ${id}\nx-id: ${id}\n${parent}x-through: "${through}"\n---\n# ${id}\n\nText.\n`;
  write('topics/area.md', page('area', '', '2026-03-01T00:00:00Z'));
  write('topics/kind.md', page('kind', 'x-nsz-parent: area\n', '2026-03-05T00:00:00Z'));
  write('topics/tool.md', page('tool', 'x-nsz-parent: kind\n', '2026-03-05T00:00:00Z'));
  write('events/2026-03-04-step.md', '---\ntype: report\ntitle: Step\nx-id: step\nx-nsz-parent: tool\ngenerated: {by: shop, at: "2026-03-04T00:00:00Z"}\n---\n# Step\n\nText.\n');
  write('index.md', readFileSync(join(base, 'wiki/index.md'), 'utf8') + ['area', 'kind', 'tool'].map(id => `* [${id}](topics/${id}.md)\n`).join(''));
  const { findings } = check(2);
  assert.deepEqual(findings.filter(x => x.startsWith('bring')), ['bring topics/area.md up to date, then x-through. Newer events: 1, latest events/2026-03-04-step.md']);
});
