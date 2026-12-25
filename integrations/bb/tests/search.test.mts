import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { writeFileSync, symlinkSync, renameSync } from 'node:fs';
import { createFakePluginHost } from '@get-bb/plugin-sdk/testing';
import plugin from '../server.ts';
import host from '../host.ts';
import { articlePath, extractIndex } from '../snapshot.ts';
import { eventFor, frameHtml } from '../frame.ts';
import { lazyFixture } from './document-fixture.mts';

const stamp = (raw) => createHash('sha256').update(extractIndex(raw)).digest('hex');
const scope = { project: 'sample', frame: 1, step: 1, query: 'Current' };

async function setup(t) {
  const fixture = lazyFixture(t);
  const { root, input, snapshot } = fixture;
  const calls = [];
  const { bb, harness } = createFakePluginHost({
    pluginId: 'meatmap',
    experimental_callHostRpc: ({ method, input, hostId }) => {
      calls.push({ method, hostId });
      return host.handlers[method](input, { signal: new AbortController().signal });
    },
    sdk: {
      threads: { storageLocation: async ({ threadId }) => {
        assert.equal(threadId, input.threadId);
        return { hostId: 'local', storageRootPath: root };
      } },
    },
  });
  t.after(() => harness.lifecycle.dispose());
  await plugin(bb);
  const args = { ...input, ...scope, stamp: stamp(snapshot) };
  const search = (fields = {}) => harness.behavior.callRpc('searchDocuments', { ...args, ...fields });
  return { ...fixture, search, calls };
}

test('BB finds visible words on the storage host and returns only matching IDs for the displayed frame', async t => {
  const { search, calls } = await setup(t);
  assert.deepEqual(await search(), { status: 'ready', ids: ['answer'] });
  assert.deepEqual(calls, [{ method: 'search', hostId: 'local' }]);
  assert.deepEqual(await search({ frame: 0 }), { status: 'ready', ids: [] });
  assert.deepEqual(await search({ query: 'PREVIOUS, answer', frame: 0 }), { status: 'ready', ids: ['answer'] });
  assert.deepEqual(await search({ project: 'other' }), { status: 'stale' });
  assert.deepEqual(await search({ step: 2 }), { status: 'stale' });
  assert.deepEqual(await search({ stamp: 'a'.repeat(64) }), { status: 'stale' });
  for (const fields of [{ file: '../other.json' }, { storage: '/' }, { query: 'x'.repeat(161) }, { step: 0 }])
    await assert.rejects(() => search(fields));
});

test('a later step, discarded revisions and hidden link destinations do not produce hits', async t => {
  const { root, input, index, search } = await setup(t);
  const part = index.frames[1];
  part.steps.push({ ...part.steps[0], focus: 'answer' });
  const doc = part.nodes.find(n => n.id === 'answer');
  doc.step = 2;
  const body = '# Answer\n\n[Naïve approach](https://example.org/hidden-target)\n\n<!-- hidden-note -->\n\n| Item |\n| --- |\n| OKF |';
  doc.article = createHash('sha256').update(body).digest('hex');
  writeFileSync(join(root, articlePath(input.file, doc.article)), body);
  const updated = JSON.stringify(index);
  writeFileSync(join(root, input.file), updated);
  const fresh = { stamp: stamp(updated), query: 'naive' };
  assert.deepEqual(await search(), { status: 'stale' });
  assert.deepEqual(await search(fresh), { status: 'ready', ids: [] });
  assert.deepEqual(await search({ ...fresh, step: 2 }), { status: 'ready', ids: ['answer'] });
  for (const query of ['hidden', 'current', 'previous'])
    assert.deepEqual(await search({ ...fresh, query, step: 2 }), { status: 'ready', ids: [] });
  assert.deepEqual(await search({ ...fresh, query: 'okf', step: 2 }), { status: 'ready', ids: ['answer'] });
});

test('missing, redirected or corrupt articles cannot lead to partial results', async t => {
  const { root, input, search, key } = await setup(t);
  const file = join(root, articlePath(input.file, key().article));
  renameSync(file, file + '.old');
  assert.deepEqual(await search(), { status: 'unavailable' });
  writeFileSync(file, '# Answer\n\nCurrent.');
  assert.deepEqual(await search(), { status: 'unavailable' });
  renameSync(file, file + '.bad');
  symlinkSync(file + '.old', file);
  assert.deepEqual(await search(), { status: 'unavailable' });
});

test('only the current sandbox can request search, with a private reply port and no client-supplied path', t => {
  const { snapshot, index } = lazyFixture(t);
  assert.match(frameHtml(snapshot).slice(0, 200), /data-mm-search/);
  const child = {}, port = {};
  const data = { ...scope, type: 'mm.search', file: '/other', storage: '/', threadId: 'other' };
  const run = (extra) => eventFor({ data, origin: 'null', source: child, ports: [port], ...extra },
    child, new Set(), index);
  assert.deepEqual(run({}), { search: scope, port });
  for (const bad of [{ source: {} }, { origin: 'https://other.invalid' }, { ports: [] },
    { data: { ...data, frame: 2 } }, { data: { ...data, query: ' ' } }]) assert.equal(run(bad), null);
});
