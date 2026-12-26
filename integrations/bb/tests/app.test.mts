import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createHash } from 'node:crypto';
import { demo } from '../frame.ts';
import { themeKeys } from '../theme.ts';
import { extract } from '../snapshot.ts';
import { documentPage, lazyFixture } from './document-fixture.mts';
import { fakeIndexedDB } from './indexeddb-fixture.mts';
import { savedMap, saveMap } from '../saved-map.ts';
const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://example.invalid/' });
for (const k of [
  'window',
  'document',
  'navigator',
  'Element',
  'HTMLElement',
  'MutationObserver',
  'Node',
  'HTMLIFrameElement',
  'Event',
  'MouseEvent',
  'MessageEvent',
  'DOMException',
  'getComputedStyle',
]) {
  Object.defineProperty(globalThis, k, { value: dom.window[k], configurable: true, writable: true });
}
const { loadPluginApp, renderSlot } = await import('@get-bb/plugin-sdk/testing/app');
const app = await loadPluginApp(() => import('../app.tsx'));
const props = { threadId: 'thr_example', environment: null, params: null };
test('only the project tab is fixed and no chat renderer is registered', () => {
  assert.deepEqual(app.messageDirectives, []);
  assert.deepEqual(app.tabs.filter(slot => slot.availability === 'fixed').map(slot => slot.id), ['project-map']);
});
const readMap = () => ({ status: 'ready', snapshot: demo, edited: 10000 });
test.after(() => dom.window.close());
test('only the mounted sandbox receives live presentation tokens without a map reload', async (t) => {
  const slot = renderSlot(app.tabs[0], props, { rpc: { readMap } });
  const frame = await slot.findByTitle('Meat Map') as HTMLIFrameElement;
  const appRoot = document.documentElement;
  const { port1, port2 } = new MessageChannel();
  const messages = [];
  port1.onmessage = event => messages.push(event.data);
  t.after(() => {
    slot.lifecycle.unmount();
    port1.close();
    port2.close();
    appRoot.style.removeProperty('color-scheme');
  });
  const request = (source, origin) => window.dispatchEvent(new MessageEvent('message', {
    source, origin, data: { type: 'mm.theme' }, ports: [port2],
  }));
  frame.style.setProperty('--background', 'rgb(20, 21, 22)');
  frame.style.setProperty('--timeline-accent', 'rgb(30, 80, 140)');
  frame.style.setProperty('--success-foreground', 'rgb(30, 120, 70)');
  frame.style.setProperty('--warning-text', 'var(--foreign-token)');
  frame.style.setProperty('--font-sans', '"Inter Variable", sans-serif');
  frame.style.setProperty('--border', 'url(https://example.invalid)');
  frame.style.setProperty('--not-a-theme-token', 'excluded');
  appRoot.style.colorScheme = 'dark';
  request(window, 'null');
  request(frame.contentWindow, 'https://other.invalid');
  request(frame.contentWindow, 'null');
  await t.waitFor(() => assert.equal(messages.length, 1));
  assert.equal(messages[0].scheme, 'dark');
  assert.equal(messages[0].values[themeKeys.indexOf('background')], 'rgb(20, 21, 22)');
  assert.equal(messages[0].values[themeKeys.indexOf('timeline-accent')], 'rgb(30, 80, 140)');
  assert.equal(messages[0].values[themeKeys.indexOf('success-foreground')], 'rgb(30, 120, 70)');
  assert.equal(messages[0].values[themeKeys.indexOf('warning-text')], '');
  assert.equal(messages[0].values[themeKeys.indexOf('font-sans')], '"Inter Variable", sans-serif');
  assert.doesNotMatch(JSON.stringify(messages), /example.invalid|excluded|thr_example/);
  frame.style.removeProperty('--background');
  frame.style.removeProperty('--timeline-accent');
  appRoot.style.colorScheme = 'light';
  await t.waitFor(() => assert.equal(messages.length, 2));
  assert.equal(messages[1].scheme, 'light');
  assert.equal(messages[1].values[themeKeys.indexOf('background')], '');
  assert.equal(messages[1].values[themeKeys.indexOf('timeline-accent')], '');
  assert.equal(slot.inspection.rpcCalls.length, 1);
  assert.equal(await slot.findByTitle('Meat Map'), frame);
});
test('only the matching sandbox and an indexed edition can request a private document', async (t) => {
  const { snapshot, key, input } = lazyFixture(t);
  const calls = [];
  const slot = renderSlot(
    app.tabs[0],
    { ...props, params: { file: input.file } },
    {
      rpc: {
        readMap: () => ({ status: 'ready', snapshot, edited: 10000 }),
        readDocument: (args) => {
          calls.push(args);
          return { status: 'ready', body: '# Answer\n\nCurrent answer.' };
        },
      },
    },
  );
  t.after(() => slot.lifecycle.unmount());
  const iframe = (await slot.findByTitle('Meat Map')) as HTMLIFrameElement;
  assert.ok(iframe.contentWindow);
  assert.doesNotMatch(iframe.srcdoc, /Current answer|Previous answer|original question/);
  const { port1, port2 } = new MessageChannel();
  t.after(() => {
    port1.close();
    port2.close();
  });
  let answer;
  port1.onmessage = (e) => {
    answer = e.data;
  };
  const send = (extra = {}, source = iframe.contentWindow, origin = 'null') =>
    window.dispatchEvent(
      new MessageEvent('message', {
        source,
        origin,
        data: { type: 'mm.document', ...key(), ...extra },
        ports: [port2],
      }),
    );
  send({ article: 'a'.repeat(64) });
  send({}, window);
  send({}, iframe.contentWindow, 'https://other.invalid');
  assert.equal(calls.length, 0);
  send({ threadId: 'thr_other', file: 'reports/meatmap-other.json' });
  assert.equal(slot.inspection.rpcCalls.length, 2);
  await t.waitFor(() => assert.equal(answer?.status, 'ready'));
  assert.deepEqual(calls, [{ ...input, ...key() }]);
});
test('the BB shell pins a search to its displayed snapshot and returns only matching IDs to the requester', async (t) => {
  const { snapshot, input } = lazyFixture(t);
  const calls = [];
  const slot = renderSlot(
    app.tabs[0],
    { ...props, params: { file: input.file } },
    { rpc: {
      readMap: () => ({ status: 'ready', snapshot, edited: 10000 }),
      searchDocuments: args => { calls.push(args); return { status: 'ready', ids: ['answer'] }; },
    } },
  );
  const { port1, port2 } = new MessageChannel();
  t.after(() => { slot.lifecycle.unmount(); port1.close(); port2.close(); });
  const iframe = (await slot.findByTitle('Meat Map')) as HTMLIFrameElement;
  assert.match(iframe.srcdoc.slice(0, 200), /data-mm-search/);
  const reply = [];
  port1.onmessage = e => reply.push(e.data);
  const query = { project: 'sample', frame: 1, step: 1, query: 'Current' };
  window.dispatchEvent(new MessageEvent('message', {
    source: iframe.contentWindow, origin: 'null', ports: [port2],
    data: { type: 'mm.search', ...query, file: 'reports/meatmap-other.json', threadId: 'thr_other', stamp: 'tampered' },
  }));
  await t.waitFor(() => assert.deepEqual(reply, [{ status: 'ready', ids: ['answer'] }]));
  assert.deepEqual(calls, [{ ...query, ...input, stamp: createHash('sha256').update(snapshot).digest('hex') }]);
  assert.equal(slot.inspection.rpcCalls.length, 2);
});
test('the BB preview opens only the last checked file from this thread and edition', async (t) => {
  const { snapshot, key, input } = lazyFixture(t);
  const checks = [];
  const slot = renderSlot(
    app.tabs[0],
    { ...props, params: { file: input.file } },
    {
      rpc: {
        readMap: () => ({ status: 'ready', snapshot, edited: 10000 }),
        checkDocument: (args) => new Promise(resolve => checks.push({ args, resolve })),
      },
      openFilePreview: () => true,
    },
  );
  t.after(() => slot.lifecycle.unmount());
  const iframe = (await slot.findByTitle('Meat Map')) as HTMLIFrameElement;
  assert.match(iframe.srcdoc, /data-mm-bb data-mm-file-preview/);
  const send = (frame, extra = {}, source = iframe.contentWindow) => window.dispatchEvent(
    new MessageEvent('message', {
      source, origin: 'null', data: { type: 'mm.preview', ...key(frame), ...extra },
    }),
  );
  send(0, { article: '../secret.md' });
  send(0, { revision: key(1).revision });
  send(0, {}, window);
  assert.equal(checks.length, 0);
  send(1);
  send(0, { path: 'other.md', threadId: 'thr_other', file: 'reports/meatmap-other.json' });
  await t.waitFor(() => assert.equal(checks.length, 2));
  assert.deepEqual(checks[1].args, { ...input, ...key(0) });
  checks[1].resolve({ status: 'ready' });
  await t.waitFor(() => assert.equal(slot.inspection.navigateCalls.length, 1));
  checks[0].resolve({ status: 'ready' });
  send(1);
  await t.waitFor(() => assert.equal(checks.length, 3));
  checks[2].resolve({ status: 'stale' });
  await slot.findByRole('alert');
  assert.deepEqual(slot.inspection.navigateCalls, [{
    method: 'experimental_openFilePreview',
    options: {
      target: {
        kind: 'thread-storage', threadId: props.threadId,
        path: 'reports/meatmap-test.articles/' + key(0).article + '.md',
      },
      location: null,
    },
  }]);
});

test('a linked file opens in BB and a picture returns to the map only for a listed path', async (t) => {
  const { snapshot: plain, input } = lazyFixture(t);
  const index = JSON.parse(plain);
  const digest = 'b'.repeat(64);
  index.frames[1].files = { 'notes/plate.png': digest, 'notes/prices.csv': digest };
  const snapshot = JSON.stringify(index);
  const calls = [];
  let status = 'ready';
  const slot = renderSlot(app.tabs[0], { ...props, params: { file: input.file } }, {
    rpc: {
      readMap: () => ({ status: 'ready', snapshot, edited: 10000 }),
      checkFile: (args) => { calls.push(args); return status === 'ready' ? { status, target: 'reports/checked' } : { status }; },
      readPicture: (args) => { calls.push(args); return { status: 'ready', type: 'image/png', data: 'AA==' }; },
    },
    openFilePreview: () => true,
  });
  const { port1, port2 } = new MessageChannel();
  t.after(() => { slot.lifecycle.unmount(); port1.close(); port2.close(); });
  const iframe = (await slot.findByTitle('Meat Map')) as HTMLIFrameElement;
  const reply = [];
  port1.onmessage = e => reply.push(e.data);
  const send = (type, path, extra = {}, ports = [], source = iframe.contentWindow) => window.dispatchEvent(
    new MessageEvent('message', { source, origin: 'null', ports, data: { type, project: 'sample', frame: 1, path, ...extra } }));
  send('mm.file', 'notes/other.csv');
  send('mm.file', '../notes/prices.csv');
  send('mm.file', 'notes/prices.csv', { frame: 0 });
  send('mm.file', 'notes/prices.csv', {}, [], window);
  send('mm.picture', 'notes/prices.csv', {}, [port2]);
  send('mm.picture', 'notes/plate.png');
  assert.equal(calls.length, 0);
  send('mm.file', 'notes/prices.csv', { threadId: 'thr_other', file: 'reports/meatmap-other.json', target: 'other' });
  await t.waitFor(() => assert.equal(slot.inspection.navigateCalls.length, 1));
  send('mm.picture', 'notes/plate.png', {}, [port2]);
  await t.waitFor(() => assert.deepEqual(reply, [{ status: 'ready', type: 'image/png', data: 'AA==' }]));
  const asked = { ...input, project: 'sample', frame: 1 };
  assert.deepEqual(calls, [{ ...asked, path: 'notes/prices.csv' }, { ...asked, path: 'notes/plate.png' }]);
  status = 'stale';
  send('mm.file', 'notes/prices.csv');
  assert.match((await slot.findByRole('alert')).textContent, /no longer in the map/);
  assert.deepEqual(slot.inspection.navigateCalls, [{
    method: 'experimental_openFilePreview',
    options: { target: { kind: 'thread-storage', threadId: props.threadId, path: 'reports/checked' }, location: null },
  }]);
});

test('a refused file preview leaves the map available for another click', async (t) => {
  const { snapshot, key, input } = lazyFixture(t);
  let accept = false;
  const slot = renderSlot(
    app.tabs[0],
    { threadId: input.threadId, environment: null, params: { file: input.file } },
    {
      rpc: {
        readMap: () => ({ status: 'ready', snapshot, edited: null }),
        checkDocument: () => ({ status: 'ready' }),
      },
      openFilePreview: () => accept,
    },
  );
  t.after(() => slot.lifecycle.unmount());
  const iframe = (await slot.findByTitle('Meat Map')) as HTMLIFrameElement;
  const click = () => window.dispatchEvent(new MessageEvent('message', {
    source: iframe.contentWindow, origin: 'null', data: { type: 'mm.preview', ...key() },
  }));
  click();
  assert.match((await slot.findByRole('alert')).textContent, /could not open/);
  accept = true;
  click();
  await t.waitFor(() => assert.equal(slot.inspection.navigateCalls.length, 2));
  assert.equal(iframe.parentElement?.querySelector('[role=alert]'), null);
  assert.equal(await slot.findByTitle('Meat Map'), iframe);
});

test('snapshot tab uses the bundled document reader for a v3 project', async t => {
  const snapshot = extract(documentPage(t));
  const slot = renderSlot(app.tabs[0], props, {
    rpc: { readMap: () => ({ status: 'ready', snapshot, edited: 10000 }) },
  });
  t.after(() => slot.lifecycle.unmount());
  const iframe = await slot.findByTitle('Meat Map');
  assert.equal(iframe.getAttribute('sandbox'), 'allow-scripts');
  assert.equal(extract(iframe.getAttribute('srcdoc')), snapshot);
  assert.doesNotMatch(iframe.getAttribute('srcdoc'), /data-mm-bb data-mm-file-preview/);
  assert.match(iframe.getAttribute('srcdoc'), /The original question/);
  assert.equal(iframe.parentElement.firstElementChild.textContent.includes('Snapshot ·'), false);
});
test('only listed materials in the reader reach the host navigation API', async (t) => {
  const ref = '@thread:thr_example#msg=57';
  const url = 'https://example.org/call#t=18';
  const model = JSON.parse(extract(documentPage(t)));
  const node = model.frames[0].nodes[0];
  node.sources = [ref, url];
  node.materials = [{ kind: 'prompt', label: 'Question', ref }, { kind: 'meeting', label: 'Call', ref: url }];
  const slot = renderSlot(app.tabs[0], props, {
    rpc: { readMap: () => ({ status: 'ready', snapshot: JSON.stringify(model) }) },
    openUrl: () => true,
  });
  t.after(() => slot.lifecycle.unmount());
  const iframe = (await slot.findByTitle('Meat Map')) as HTMLIFrameElement;
  for (const address of [ref + '1', url + '0', ref, url]) {
    window.dispatchEvent(new MessageEvent('message', {
      source: iframe.contentWindow, origin: 'null', data: { type: 'mm.source', ref: address },
    }));
  }
  assert.deepEqual(slot.inspection.navigateCalls, [
    { method: 'toThread', threadId: 'thr_example', options: { messageSeq: 57 } },
    { method: 'openUrl', url },
  ]);
});

test('demo tab renders locally in an isolated frame', async (t) => {
  const slot = renderSlot(app.tabs[0], { ...props, params: { demo: 'true' } });
  t.after(() => slot.lifecycle.unmount());
  const iframe = await slot.findByTitle('Meat Map');
  assert.equal(iframe.getAttribute('sandbox'), 'allow-scripts');
  assert.equal(iframe.getAttribute('referrerpolicy'), 'no-referrer');
  assert.match(iframe.getAttribute('srcdoc'), /data-mm-bb/);
  assert.equal(slot.inspection.rpcCalls.length, 0);
});
test('side tab refreshes only matching snapshots', async t => {
  const slot = renderSlot(app.tabs[0], props, { rpc: { readMap } });
  t.after(() => slot.lifecycle.unmount());
  await slot.findByTitle('Meat Map');
  assert.equal(slot.inspection.rpcCalls.length, 1);
  assert.equal(slot.queryByRole('button', { name: 'Open in panel' }), null);
  await slot.behavior.emitRealtime('meatmap-updated', { file: 'reports/meatmap.html', threadId: 'another' });
  assert.equal(slot.inspection.rpcCalls.length, 1);
  await slot.behavior.emitRealtime('meatmap-updated', {
    file: 'reports/meatmap.html',
    threadId: 'thr_example',
  });
  await slot.findByTitle('Meat Map');
  assert.equal(slot.inspection.rpcCalls.length, 2);
});
test('an empty thread panel offers the example and stays read-only', async (t) => {
  const slot = renderSlot(
    app.tabs[0],
    { threadId: props.threadId, environment: null, params: null },
    { rpc: { readMap: () => ({ status: 'unavailable' }) } },
  );
  t.after(() => slot.lifecycle.unmount());
  const demoButton = await slot.findByText('Open demo');
  demoButton.click();
  await slot.findByTitle('Meat Map');
  assert.equal(slot.inspection.rpcCalls.length, 1);
});
test('bad tab parameters never fetch a file', async (t) => {
  const slot = renderSlot(app.tabs[0], {
    ...props,
    params: { file: 'reports/unrelated.html' },
  });
  t.after(() => slot.lifecycle.unmount());
  await slot.findByRole('alert');
  assert.equal(slot.inspection.rpcCalls.length, 0);
});

const active = { threadId: 'thr_panel', environment: { id: 'env_a' } };
test('fixed tab discovers a project without starting a turn and sends only on click', async t => {
  const calls = [];
  const slot = renderSlot(app.tabs[1], active, { rpc: {
    projectMap: (args) => { calls.push(args); return { status: 'missing' }; },
    requestMap: (args) => { calls.push(args); return { sent: true }; },
  } });
  t.after(() => slot.lifecycle.unmount());
  const button = await slot.findByText('Initialize Meat Map');
  assert.deepEqual(calls, [{ threadId: 'thr_panel', environmentId: 'env_a' }]);
  assert.match(slot.getByText(/Agents scale/).textContent, /Meat doesn't/);
  button.click();
  await slot.findByText('Request sent to this thread.');
  assert.deepEqual(calls[1], { threadId: 'thr_panel', environmentId: 'env_a', intent: 'initialize' });
  assert.equal(slot.queryAllByText('Initialize Meat Map').length, 0);
});

test('hostless and invalid projects never offer a fresh initialization', async t => {
  const none = renderSlot(app.tabs[1], { ...active, environment: null });
  t.after(() => none.lifecycle.unmount());
  await none.findByText(/Choose a project folder/);
  assert.equal(none.inspection.rpcCalls.length, 0);
  const slot = renderSlot(app.tabs[1], active, { rpc: { projectMap: () => ({ status: 'invalid' }) } });
  t.after(() => slot.lifecycle.unmount());
  await slot.findByText(/Check the version/);
  assert.equal(slot.queryAllByRole('button').length, 0);
});

test('fixed project tab holds the viewport across edits and opens the bound Markdown in BB', async t => {
  const { snapshot, key, input } = lazyFixture(t);
  let next = snapshot;
  let revision = 'a';
  let reads = 0, polls = 0;
  const checks = [];
  const slot = renderSlot(app.tabs[1], active, {
    rpc: {
      projectMap: () => {
        polls++;
        return { status: 'ready', owner: input.threadId, file: input.file, revision: revision.repeat(64) };
      },
      readMap: () => { reads++; return { status: 'ready', snapshot: next, edited: 10000 }; },
      checkDocument: args => { checks.push(args); return { status: 'ready' }; },
    },
    openFilePreview: () => true,
  });
  t.after(() => slot.lifecycle.unmount());
  const iframe = (await slot.findByTitle('Meat Map')) as HTMLIFrameElement;
  assert.equal(iframe.style.height, '100%');
  assert.match(iframe.srcdoc, /data-mm-bb data-mm-file-preview data-mm-panel/);
  assert.doesNotMatch(iframe.srcdoc, /Current answer|Previous answer/);
  const { port1, port2 } = new MessageChannel();
  t.after(() => { port1.close(); port2.close(); });
  const updates = [];
  port1.onmessage = e => updates.push(e.data);
  const send = (data, ports = []) => window.dispatchEvent(new MessageEvent('message',
    { source: iframe.contentWindow, origin: 'null', data, ports }));
  send({ type: 'mm.live' }, [port2]);
  document.dispatchEvent(new Event('visibilitychange'));
  await t.waitFor(() => assert.equal(polls, 2));
  assert.equal(reads, 1);
  next = snapshot.replaceAll('Sample', 'Updated');
  revision = 'b';
  document.dispatchEvent(new Event('visibilitychange'));
  await t.waitFor(() => assert.equal(updates.length, 1));
  assert.equal(updates[0], next);
  assert.ok((await slot.findByTitle('Meat Map')) === iframe);
  send({ type: 'mm.preview', ...key() });
  await t.waitFor(() => assert.equal(slot.inspection.navigateCalls.length, 1));
  assert.deepEqual(checks[0], { ...input, ...key() });
});

// The project tab with a browser store. The host answers when the test says so.
function savedTab(t, rows = null) {
  const { snapshot, input } = lazyFixture(t);
  const store = fakeIndexedDB();
  for (const [key, value] of rows ?? []) store.rows.set(key, value);
  globalThis.indexedDB = store.factory as unknown as IDBFactory;
  t.after(() => { delete globalThis.indexedDB; });
  const host = { asked: [], reads: 0, snapshot };
  const ready = (revision: string) => ({ status: 'ready', owner: input.threadId, file: input.file, revision: revision.repeat(64) });
  const open = () => {
    const slot = renderSlot(app.tabs[1], active, { rpc: {
      projectMap: () => new Promise((resolve, reject) => host.asked.push({ resolve, reject })),
      readMap: () => { host.reads++; return { status: 'ready', snapshot: host.snapshot, edited: 10000 }; },
    } });
    const notes = [];
    const listen = async () => {
      const iframe = await slot.findByTitle('Meat Map') as HTMLIFrameElement;
      const { port1, port2 } = new MessageChannel();
      port1.onmessage = e => notes.push(e.data);
      t.after(() => { port1.close(); port2.close(); });
      window.dispatchEvent(new MessageEvent('message',
        { source: iframe.contentWindow, origin: 'null', data: { type: 'mm.live' }, ports: [port2] }));
      return iframe;
    };
    return { slot, notes, listen };
  };
  const answer = async (value) => {
    await t.waitFor(() => assert.ok(host.asked.length));
    host.asked.shift().resolve(value);
  };
  const poll = () => document.dispatchEvent(new Event('visibilitychange'));
  return { snapshot, store, host, ready, open, answer, poll, saved: (at = Date.now()) => ['env_a', { ...ready('a'), status: undefined, snapshot, at }] };
}

test('the tab opens on the saved map and updates it in place', async t => {
  const tab = savedTab(t);
  const first = tab.open();
  await first.slot.findByText('Looking for a project map…');
  await tab.answer(tab.ready('a'));
  await first.slot.findByTitle('Meat Map');
  await t.waitFor(() => assert.equal(tab.store.rows.get('env_a')?.snapshot, tab.snapshot));
  first.slot.lifecycle.unmount();
  tab.host.asked.length = 0;
  const { slot, notes, listen } = tab.open();
  t.after(() => slot.lifecycle.unmount());
  const iframe = await listen();
  assert.equal(tab.host.reads, 1);
  // The host is slow, so the reader says that this is an earlier copy.
  await t.waitFor(() => assert.equal(notes.at(-1)?.note?.text, 'Updating…'));
  tab.host.snapshot = tab.snapshot.replaceAll('Sample', 'Updated');
  await tab.answer(tab.ready('b'));
  await t.waitFor(() => assert.deepEqual(notes.slice(1), [tab.host.snapshot, { note: null }]));
  assert.equal(await slot.findByTitle('Meat Map'), iframe);
  await t.waitFor(() => assert.equal(tab.store.rows.get('env_a').snapshot, tab.host.snapshot));
});

test('an unchanged saved map needs no second download and a quick check shows no note', async t => {
  const tab = savedTab(t);
  tab.store.rows.set(...tab.saved());
  const { slot, notes, listen } = tab.open();
  t.after(() => slot.lifecycle.unmount());
  await listen();
  await tab.answer(tab.ready('a'));
  await new Promise(resolve => setTimeout(resolve, 700));
  assert.deepEqual([notes, tab.host.reads], [[], 0]);
});

test('a lost project folder keeps the saved map with its time, any other answer removes it', async t => {
  const tab = savedTab(t);
  tab.store.rows.set(...tab.saved(new Date(2026, 2, 1, 18, 20).getTime()));
  const { slot, notes, listen } = tab.open();
  t.after(() => slot.lifecycle.unmount());
  const iframe = await listen();
  await tab.answer({ status: 'unavailable' });
  await t.waitFor(() => assert.equal(notes.at(-1)?.note?.text, 'Saved 1 Mar, 18:20'));
  assert.equal(await slot.findByTitle('Meat Map'), iframe);
  assert.ok(tab.store.rows.has('env_a'));
  tab.poll();
  await tab.answer({ status: 'missing' });
  await slot.findByText('Initialize Meat Map');
  assert.equal(slot.queryAllByTitle('Meat Map').length, 0);
  await t.waitFor(() => assert.equal(tab.store.rows.size, 0));
});

test('the browser keeps eight recent maps and ignores a damaged one', async t => {
  const tab = savedTab(t);
  const [, map] = tab.saved();
  for (let n = 0; n < 10; n++) await saveMap('env_' + n, { ...map, at: n + 1 });
  assert.deepEqual([...tab.store.rows.keys()], [2, 3, 4, 5, 6, 7, 8, 9].map(n => 'env_' + n));
  assert.equal((await savedMap('env_9')).snapshot, tab.snapshot);
  tab.store.rows.set('env_9', { ...map, snapshot: '{"version":4}' });
  tab.store.rows.set('env_8', { ...map, file: '../other.json' });
  assert.deepEqual(await Promise.all(['env_9', 'env_8', 'env_0'].map(savedMap)), [null, null, null]);
  delete globalThis.indexedDB;
  assert.equal(await savedMap('env_7'), null);
});
