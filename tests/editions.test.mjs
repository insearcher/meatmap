import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { document, pack, pin, resolve } from '../core/documents.mjs';
import { documentStory } from '../adapters/document-view.mjs';
import { render } from '../cli/html.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
function fixture(t) {
  const tmp = mkdtempSync(join(tmpdir(), 'editions-'));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const folder = join(tmp, 'project');
  cpSync(join(root, 'example'), folder, { recursive: true });
  const run = (action, ...args) => spawnSync(process.execPath, [join(root, 'map.mjs'), action, folder, ...args],
    { encoding: 'utf8' });
  return { folder, run, file: join(folder, 'docs', 'question.md') };
}

function refused(result) {
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.ok(result.stderr);
}

test('the example lookup returns the exact Markdown and accepts a unique short reference', t => {
  const { run, file } = fixture(t);
  const source = readFileSync(file, 'utf8');
  const result = run('pin', 'question');
  assert.equal(result.status, 0);
  const ref = JSON.parse(result.stdout);
  assert.deepEqual(ref, pin(document(source)));
  assert.equal(ref.edition.slice(0, 12), '128d56a8ff72');
  for (const id of [ref.edition, ref.edition.slice(0, 12)]) {
    const current = run('lookup', 'ferry/question@' + id);
    assert.equal(current.status, 0);
    assert.equal(current.stdout, source);
    assert.equal(current.stderr, '');
  }
});

test('a missing edition never falls back to the current text and archives stay outside the HTML', t => {
  const { run, file, folder } = fixture(t);
  const source = readFileSync(file, 'utf8');
  const { edition } = pin(document(source));
  const address = 'ferry/question@' + edition;
  writeFileSync(file, source.replace('19:00', '20:00'));
  refused(run('lookup', address));
  mkdirSync(join(folder, 'editions'));
  const archive = join(folder, 'editions', edition + '.md');
  writeFileSync(archive, source);
  const old = run('lookup', address);
  assert.equal(old.status, 0);
  assert.match(old.stderr, /Historical edition/);
  assert.equal(old.stdout, source);
  const html = render(documentStory(folder));
  assert.ok(html.includes('20:00 crossing'));
  assert.ok(!html.includes('19:00 crossing'));
  writeFileSync(archive, source + '\n');
  refused(run('lookup', address));
});

test('missing evidence blocks a new pin and flags direct reads', t => {
  const { run, folder } = fixture(t);
  const missing = pin(document(pack({ id: 'cost', role: 'report', by: 'Crew' }, '# Cost\n\nUnverified')));
  const file = join(folder, 'docs', 'trial.md');
  const md = readFileSync(file, 'utf8').replace('role:', 'uses: ' + JSON.stringify([missing]) + '\nrole:');
  writeFileSync(file, md);
  refused(run('pin', 'trial'));
  const read = run('lookup', 'ferry/trial@' + document(md).revision);
  assert.equal(read.status, 0);
  assert.equal(read.stdout, md);
  assert.match(read.stderr, /needs review/);
});

test('reject unrelated, invalid and incomplete references without returning text', t => {
  const { run } = fixture(t);
  for (const ref of ['other/question@128d56a8ff72', 'ferry/cost@128d56a8ff72', 'ferry/question@128d56a8',
    'ferry/question', '../question@128d56a8ff72']) refused(run('lookup', ref));
  refused(run('pin', 'missing'));
  refused(run('pin', 'question', 'extra'));
  refused(run('lookup'));
});

test('a prefix shared by different editions is ambiguous', () => {
  const doc = { id: 'letter', revision: '1'.repeat(64) };
  const old = { ...doc, revision: '1'.repeat(12) + '2'.repeat(52) };
  const project = { key: 'demo', by: new Map([[doc.id, doc]]), archive: [old] };
  assert.throws(() => resolve(project, 'demo/letter@' + '1'.repeat(12)), /ambiguous/);
  assert.deepEqual(resolve(project, 'demo/letter@' + old.revision), { doc: old, current: false });
});
