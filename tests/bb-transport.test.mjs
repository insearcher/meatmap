import test from 'node:test';
import assert from 'node:assert/strict';
import { articleTarget, previewArticle, requestArticle, searchBB, subscribePanel } from '../src/bb/bridge.mjs';

function frame(t) {
  const calls = [];
  globalThis.window = {
    parent: { postMessage(data, origin, ports) { calls.push({ data, port: ports?.[0] }); } },
    addEventListener(name, close) { t.after(close); },
  };
  globalThis.document = { documentElement: { hasAttribute: () => true } };
  t.after(() => {
    for (const { port } of calls) port?.close();
    delete globalThis.window;
    delete globalThis.document;
  });
  return calls;
}

const target = { project: 'demo', frame: 0, id: 'report', revision: 'r1', article: 'a1' };

test('only an exact article target crosses the BB boundary', async t => {
  const calls = frame(t);
  const extended = { ...target, path: 'example.md', threadId: 'other', type: 'other' };
  assert.deepEqual(articleTarget([{ key: 'demo' }], 0, extended), target);
  previewArticle(extended);
  assert.deepEqual(calls.shift().data, { type: 'mm.preview', ...target });
  const replies = [];
  const cancel = requestArticle(extended, 'Report', result => replies.push(result));
  assert.deepEqual(calls[0].data, { type: 'mm.document', ...target });
  cancel();
  calls[0].port.postMessage({ status: 'ready', body: '# Report\nOld' });
  for (const [data, expected] of [
    [{ status: 'ready', body: '# Other\nOld' }, { status: 'unavailable' }],
    [{ status: 'stale' }, { status: 'stale' }],
    [{ status: 'ready', body: '# Report\nText' }, { body: '# Report\nText' }],
  ]) {
    const reply = new Promise(resolve => requestArticle(target, 'Report', resolve));
    calls.at(-1).port.postMessage(data);
    assert.deepEqual(await reply, expected);
  }
  assert.deepEqual(replies, []);
});

test('missing and disconnected hosts settle requests', async t => {
  const calls = frame(t);
  document.documentElement.hasAttribute = () => false;
  assert.deepEqual(await new Promise(resolve => requestArticle(target, 'Report', resolve)), { status: 'unavailable' });
  assert.equal(calls.length, 0);
  document.documentElement.hasAttribute = () => true;
  window.parent.postMessage = () => { throw Error('Disconnected'); };
  assert.deepEqual(await new Promise(resolve => requestArticle(target, 'Report', resolve)), { status: 'unavailable' });
  await assert.rejects(searchBB({ signal: new AbortController().signal }), /unavailable/);
});

test('the panel accepts replacement maps only on its own channel', async t => {
  const calls = frame(t);
  subscribePanel({ storage: 'embedded' }, assert.fail);
  assert.equal(calls.length, 0);
  const seen = [];
  const notes = [];
  const next = new Promise(resolve => subscribePanel({ storage: 'bb' }, map => {
    seen.push(map);
    resolve(map);
  }, note => notes.push(note)));
  assert.equal(calls[0].data.type, 'mm.live');
  const map = { version: 4, format: 'documents', storage: 'bb', frames: [{ key: 'demo' }] };
  calls[0].port.postMessage('{broken');
  for (const note of [{ text: 'Updating…', title: 'Earlier copy', extra: 1 }, { text: 1, title: '' }, null])
    calls[0].port.postMessage({ note });
  for (const data of [null, { ...map, storage: 'embedded' }, { ...map, frames: [] }, map])
    calls[0].port.postMessage(JSON.stringify(data));
  assert.deepEqual(await next, map);
  assert.deepEqual(seen, [map]);
  assert.deepEqual(notes, [{ text: 'Updating…', title: 'Earlier copy' }, null, null]);
});
