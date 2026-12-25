import test from 'node:test';
import assert from 'node:assert/strict';
import { searchBB } from '../src/bb/bridge.mjs';

test('a BB search uses a private reply channel, ignores cancelled results and reports stale data', async t => {
  const calls = [];
  globalThis.window = { parent: { postMessage(data, origin, [port]) {
    calls.push({ data, port });
  } } };
  t.after(() => {
    delete globalThis.window;
    for (const { port } of calls) port.close();
  });
  const sample = { project: 'demo', frame: 2, step: 1, query: 'OKF' };
  const cancel = new AbortController();
  const first = searchBB({ ...sample, signal: cancel.signal });
  const next = searchBB({ ...sample, signal: new AbortController().signal });
  assert.deepEqual(calls[0].data, { type: 'mm.search', ...sample });
  assert.notEqual(calls[0].port, calls[1].port);
  cancel.abort();
  await assert.rejects(first);
  calls[0].port.postMessage({ status: 'ready', ids: ['old'] });
  calls[1].port.postMessage({ status: 'ready', ids: ['proof'] });
  assert.deepEqual(await next, ['proof']);
  const stale = searchBB({ ...sample, signal: new AbortController().signal });
  calls[2].port.postMessage({ status: 'stale' });
  await assert.rejects(stale);
});
