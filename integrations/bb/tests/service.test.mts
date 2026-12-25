import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createFakePluginHost, experimental_scanPublicSdkOnly } from '@get-bb/plugin-sdk/testing';
import plugin from '../server.ts';
import { defaultFile, extract, request, sources, limit } from '../snapshot.ts';
import { frameHtml, eventFor } from '../frame.ts';
import { notes } from './notes-fixture.mts';
import { documentPage } from './document-fixture.mts';
const input = { threadId: 'thr_example', file: defaultFile };
const blob = JSON.parse(readFileSync(new URL('../assets/reader.json', import.meta.url), 'utf8'));
const older = JSON.stringify(notes);
const html = blob.head + older + blob.tail;
function setup(t, content = html) {
  const calls = [];
  const h = createFakePluginHost({
    pluginId: 'meatmap',
    sdk: {
      threads: {
        storageLocation: async ({ threadId }) => ({
          storageRootPath: '/mnt/' + threadId,
          hostId: 'remote-mac',
        }),
      },
      files: {
        read: async (args) => {
          calls.push(args);
          if (content instanceof Error) throw content;
          return {
            content,
            contentEncoding: 'utf8',
            path: args.path,
            sha256: 'f'.repeat(64),
            sizeBytes: Buffer.byteLength(content),
            modifiedAtMs: 10,
          };
        },
      },
    },
  });
  t.after(() => h.harness.lifecycle.dispose());
  return { ...h, io: h.harness.behavior, calls };
}
test('only public plugin SDK imports', () => {
  const scan = experimental_scanPublicSdkOnly(process.cwd(), {
    // Both readers tokenize visible Markdown with the same public parser.
    allow: [/^(react|jsdom|@testing-library\/react|marked)$/],
  });
  assert.deepEqual(scan.violations, []);
  assert.deepEqual(scan.privateDependencies, []);
});
test('show and read a document project from the active thread without writing', async t => {
  const page = documentPage(t);
  const {bb,io,harness} = setup(t, page);
  await plugin(bb);
  const result = await io.callRpc('readMap', input);
  assert.equal(result.snapshot,extract(page));
  const show = await io.runCli(['show'], {threadId:input.threadId});
  assert.equal(show.exitCode,0);
  assert.equal(harness.realtimeSignals.length,1);
  assert.equal(harness.inspection.sdk.callsTo('files.write').length,0);
});
test('read and show use the resolved thread host and bound root, not the server host', async (t) => {
  const { bb, io, calls, harness } = setup(t);
  await plugin(bb);
  const r = await io.callRpc('readMap', input);
  assert.equal(r.status, 'ready');
  assert.equal(JSON.parse(r.snapshot).frames.length, 4);
  assert.equal(calls[0].hostId, 'remote-mac');
  assert.equal(calls[0].rootPath, '/mnt/thr_example');
  assert.equal(calls[0].path, '/mnt/thr_example/reports/meatmap.html');
  assert.equal(r.edited, 10);
  const show = await io.runCli(['show', '--name', 'alpha'], { threadId: input.threadId });
  assert.equal(show.exitCode, 0);
  assert.equal(show.stdout.trim(), 'Verified reports/meatmap-alpha.html');
  assert.equal(harness.realtimeSignals.length, 1);
  assert.equal(calls.at(-1).path, '/mnt/thr_example/reports/meatmap-alpha.html');
  assert.equal(harness.inspection.sdk.callsTo('files.write').length, 0);
});
test('traversal, unsupported options and arbitrary files fail before a file read', async (t) => {
  const { bb, io, calls } = setup(t);
  await plugin(bb);
  for (const file of [
    '../map.html',
    'reports/anything.html',
    '/tmp/meatmap.html',
    'reports/meatmap-../.x.html',
    'reports/meatmap.html\n',
    'reports\\meatmap.html',
    'reports/meatmap-abc.html?redirect',
  ]) {
    assert.equal(request({ file }), null);
    await assert.rejects(io.callRpc('readMap', { ...input, file }));
  }
  for (const args of [
    { demo: 'yes' },
    { file: defaultFile, demo: 'true' },
    { source: 'host' },
    { threadId: 'another' },
  ])
    assert.equal(request(args), null);
  for (const args of [
    { ...input, threadId: '../wrong' },
    { ...input, hostId: 'evil' },
  ])
    await assert.rejects(io.callRpc('readMap', args));
  assert.equal((await io.runCli(['show', '--name', '../escape'], { threadId: input.threadId })).exitCode, 1);
  assert.equal((await io.runCli(['show'])).exitCode, 1);
  const hint = await io.runCli(['demo']);
  assert.match(hint.stdout, /Open demo/);
  assert.doesNotMatch(hint.stdout, /::/);
  assert.equal(calls.length, 0);
});
test('incorrect data, missing files and oversized maps yield bounded errors', async (t) => {
  for (const [content, status] of [
    ['not a report', 'invalid'],
    ['x'.repeat(limit + 1), 'large'],
    [new Error('/secret/do-not-show'), 'unavailable'],
  ]) {
    const { bb, io } = setup(t, content);
    await plugin(bb);
    assert.deepEqual(await io.callRpc('readMap', input), { status });
    const result = await io.runCli(['show'], { threadId: input.threadId });
    assert.equal(result.exitCode, 1);
    assert.doesNotMatch(result.stderr, /do-not-show/);
  }
});
test('embedded scripts supplied by a report never reach the reader', () => {
  const story = JSON.parse(older);
  story.frames[0].nodes[0].note = '</script><script>window.pwned=1</script>';
  const malicious =
    blob.head +
    JSON.stringify(story).replaceAll('<', '\\u003c') +
    '</script><script>window.fromFile=1</script>';
  const fresh = frameHtml(extract(malicious));
  assert.doesNotMatch(fresh, /window\.fromFile=1|<script>window\.pwned/);
  assert.match(fresh, /connect-src 'none'/);
  assert.match(fresh, /mm\.height/);
  assert.doesNotMatch(fresh.split('<script>').at(-1), /__name\(/);
  assert.throws(() => extract(html + html));
  assert.throws(() => extract(blob.head + '{}' + blob.tail));
});
test('navigation requires this opaque frame and a reference in the snapshot', () => {
  const ref = '@thread:thr_example#msg=24';
  const story = JSON.parse(older);
  story.frames[0].nodes[0].answer = ref;
  const allowed = sources(JSON.stringify(story));
  const source = {};
  const e = { source, origin: 'null', data: { type: 'mm.source', ref } };
  assert.deepEqual(eventFor(e, source, allowed), { threadId: 'thr_example', messageSeq: 24 });
  assert.equal(eventFor(e, {}, allowed), null);
  assert.equal(eventFor({ ...e, origin: 'https://example.org' }, source, allowed), null);
  assert.equal(eventFor(e, source, new Set()), null);
  assert.equal(eventFor({ ...e, data: { type: 'mm.height', px: 1e10 } }, source, allowed).height, 2000);
});
