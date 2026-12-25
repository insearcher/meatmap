import { test } from 'node:test';
import assert from 'node:assert/strict';
import { audit, printAudit } from '../skills/meatmap/scripts/core/audit.mjs';
import { inspect } from '../skills/meatmap/scripts/core/graph.mjs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { marketNotes } from './market-fixture.mjs';

const cli = fileURLToPath(new URL('./helper-cli.mjs', import.meta.url));

const files = new Map([
  ['one.md', '---\nsource: q/1,q/3\nanswer: q/2\nstate: done\n---\n# First\n\nSensitive note'],
]);
test('unseen, unlisted, answer-only and known sources are separate', () => {
  const g = inspect(files, ['q/1 one first', 'q/2']);
  const x = audit(g, 'q/1\r\nq/1\nq/2\nq/3\nq/4\n');
  assert.deepEqual(x, {
    messages: 4,
    mapped: 2,
    items: 1,
    context: ['q/2'],
    onlyEvidence: ['q/2'],
    unseen: ['q/4'],
    unlisted: ['q/3', 'q/4'],
    gaps: [],
    pending: true,
  });
  assert.ok(!printAudit(x).includes('Sensitive'));
});
test('a known message cannot hide a missing second assignment', () => {
  const g = inspect(files, ['q/1 one first', 'q/1 two second', 'other absent outside the audit']);
  const x = audit(g, 'q/1');
  assert.equal(x.items, 2);
  assert.deepEqual(x.unseen, []);
  assert.deepEqual(x.gaps, [{ key: 'q/1', id: 'two', issue: 'unassigned' }]);
  assert.equal(x.pending, true);
  assert.equal(audit(inspect(files, ['q/1 one first', 'q/2']), 'q/1\nq/2').pending, false);
});
test('empty inputs and raw messages cannot produce a clean audit', () => {
  for (const bad of ['', '\n', 'q/2 hi', 'a,b', 'x\x00', 'a'.repeat(513)])
    assert.throws(() => audit(inspect(files), bad));
});
test('CLI reads a stream of addresses, returns no note bodies and sets the exit status', (t) => {
  const folder = marketNotes(t);
  const run = (input) =>
    spawnSync(process.execPath, [cli, 'audit', folder, '--json'], {
      encoding: 'utf8',
      input,
    });
  const unknown = run('unseen/55\n');
  assert.equal(unknown.status, 2);
  assert.deepEqual(JSON.parse(unknown.stdout).unseen, ['unseen/55']);
  assert.equal(run('not raw text').status, 1);
  assert.equal(run('').status, 1);
});
