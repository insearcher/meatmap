import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createFakePluginHost } from '@get-bb/plugin-sdk/testing';
import plugin from '../server.ts';
import { extract, extractIndex, articleLimit } from '../snapshot.ts';
import { frameHtml } from '../frame.ts';
import { lazyFixture } from './document-fixture.mts';

test('reading paths can only name distinct articles in this frame', t => {
  const { index } = lazyFixture(t);
  const path = { id: 'check', title: 'What happened?', tag: 'Check', members: ['start', 'answer'] };
  index.frames[1].paths = [path];
  assert.deepEqual(JSON.parse(extractIndex(JSON.stringify(index))).frames[1].paths, [path]);
  for (const invalid of [null, [path, path], [{ ...path, members: ['answer', 'later'] }],
    [{ ...path, members: ['answer', 'answer'] }], [{ ...path, body: 'extra text' }]]) {
    index.frames[1].paths = invalid;
    assert.throws(() => extractIndex(JSON.stringify(index)));
  }
});

test('goals can only name articles in this frame', t => {
  const { index } = lazyFixture(t);
  const goal = { id: 'ship', label: 'Ship it', title: 'Ship the map', done: 'One stranger uses it', state: 'active', members: ['answer'] };
  const goals = { page: 'start', title: 'People can follow the work', current: [goal], outside: ['start'],
    marks: [{ page: 'start', kind: 'turn', text: 'Started over', day: '2026-02-27' }] };
  index.frames[1].goals = goals;
  assert.deepEqual(JSON.parse(extractIndex(JSON.stringify(index))).frames[1].goals, goals);
  for (const invalid of [null, { ...goals, page: 'later' }, { ...goals, outside: ['answer'] },
    { ...goals, marks: [{ ...goals.marks[0], page: 'later' }] }, { ...goals, path: '/tmp' },
    { ...goals, current: [{ ...goal, members: ['later'] }] }]) {
    index.frames[1].goals = invalid;
    assert.throws(() => extractIndex(JSON.stringify(index)));
  }
});

async function setup(t: TestContext) {
  const fixture = lazyFixture(t);
  const { root } = fixture;
  const calls: string[] = [];
  const response = { transform: (s: string) => s };
  const { bb, harness } = createFakePluginHost({
    pluginId: 'meatmap',
    sdk: {
      threads: { storageLocation: async () => ({ storageRootPath: root, hostId: 'example' }) },
      files: {
        read: async ({ path, hostId, rootPath }) => {
          assert.equal(hostId, 'example');
          assert.equal(rootPath, root);
          calls.push(path);
          const text = readFileSync(path, 'utf8');
          const content = path.endsWith('.md') ? response.transform(text) : text;
          return {
            path,
            content,
            contentEncoding: 'utf8',
            sha256: 'f'.repeat(64),
            sizeBytes: Buffer.byteLength(content),
          };
        },
      },
    },
  });
  t.after(() => harness.lifecycle.dispose());
  await plugin(bb);
  return { ...fixture, io: harness.behavior, calls, response };
}

test('opening the graph reads no Markdown and a request reads one exact edition', async (t) => {
  const { io, calls, input, key, snapshot } = await setup(t);
  const shown = await io.runCli(['show', '--name', 'test', '--lazy'], { threadId: input.threadId });
  assert.equal(shown.exitCode, 0);
  assert.equal(shown.stdout.trim(), 'Verified reports/meatmap-test.json');
  const result = await io.callRpc('readMap', input);
  assert.equal(result.snapshot, snapshot);
  assert.doesNotMatch(result.snapshot, /Current answer|Previous answer|original question/);
  assert.equal(calls.length, 2);
  assert(calls.every((v) => v.endsWith(input.file)));
  for (const [frame, word] of [
    [0, 'Previous'],
    [1, 'Current'],
  ] as const) {
    const value = await io.callRpc('readDocument', { ...input, ...key(frame) });
    assert.equal(value.status, 'ready');
    assert.equal(value.body, '# Answer\n\n' + word + ' answer.\n\n## Scope\n\nLimited coverage.\n');
    assert.ok(calls.at(-1)?.endsWith('reports/meatmap-test.articles/' + key(frame).article + '.md'));
  }
  assert.equal(calls.filter((p) => p.endsWith('.md')).length, 2);
});

test('native preview verifies the current index and digest without returning the article', async (t) => {
  const { io, input, key, response, current, save } = await setup(t);
  const args = { ...input, ...key(0) };
  await assert.rejects(io.callRpc('checkDocument', { ...args, path: 'other.md' }));
  assert.deepEqual(await io.callRpc('checkDocument', args), { status: 'ready' });
  response.transform = (s) => s.replace('Previous', 'Changed');
  assert.deepEqual(await io.callRpc('checkDocument', args), { status: 'invalid' });
  save(current);
  assert.deepEqual(await io.callRpc('checkDocument', args), { status: 'stale' });
});

test('document RPC rejects path input and excludes stale, swapped and unlisted editions', async (t) => {
  const { io, calls, input, key, current, save } = await setup(t);
  const args = { ...input, ...key(0) };
  for (const bad of [
    { hostId: 'any' },
    { file: 'reports/meatmap.html' },
    { path: 'arbitrary' },
    { file: '../reports/meatmap.json' },
    { id: '../x' },
    { frame: -1 },
    { article: '../secret' },
  ])
    await assert.rejects(io.callRpc('readDocument', { ...args, ...bad }));
  assert.equal(calls.length, 0);
  for (const changed of [
    { id: 'start' },
    { frame: 1 },
    { revision: key(1).revision },
    { article: key(1).article },
    { project: 'other' },
  ])
    assert.deepEqual(await io.callRpc('readDocument', { ...args, ...changed }), { status: 'stale' });
  save(current);
  assert.deepEqual(await io.callRpc('readDocument', args), { status: 'stale' });
  assert.ok(calls.every((s) => s.endsWith('.json')));
});

test('tampered, missing and oversized bodies produce bounded errors without falling back', async (t) => {
  const { io, input, key, response } = await setup(t);
  const read = () => io.callRpc('readDocument', { ...input, ...key() });
  response.transform = (s) => s.replace('Current', 'Changed');
  assert.deepEqual(await read(), { status: 'invalid' });
  response.transform = () => 'x'.repeat(articleLimit + 1);
  assert.deepEqual(await read(), { status: 'large' });
  response.transform = () => {
    throw Error('private storage detail');
  };
  assert.deepEqual(await read(), { status: 'unavailable' });
});

test('index, portable history and classic snapshots cannot be confused', (t) => {
  const { index, snapshot } = lazyFixture(t);
  assert.throws(() => extract(frameHtml(snapshot)));
  for (const change of [
    (m) => {
      m.articles = {};
    },
    (m) => {
      m.frames[0].nodes[0].body = 'unexpected';
    },
    (m) => {
      m.frames[0].nodes[0].article = 'invalid';
    },
    (m) => {
      m.frames[0].nodes.find((n) => n.id === 'start').article = 'c'.repeat(64);
    },
    (m) => {
      m.storage = 'inline';
    },
    (m) => {
      m.version = 3;
    },
  ]) {
    const copy = structuredClone(index);
    change(copy);
    assert.throws(() => extractIndex(JSON.stringify(copy)));
  }
});
