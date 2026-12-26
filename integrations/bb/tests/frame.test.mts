import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { JSDOM, VirtualConsole } from 'jsdom';
import { frameHtml } from '../frame.ts';
import { extract } from '../snapshot.ts';
import { documentPage } from './document-fixture.mts';

// Open the reader as a tab nobody sees: no size is ever reported. Waits of a
// second and more run 20 times faster.
async function unseen(t: TestContext, snapshot: string) {
  const sent: string[] = [];
  const dom = new JSDOM(frameHtml(snapshot, false, true), {
    runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: new VirtualConsole(),
    beforeParse(w) {
      const wait = w.setTimeout.bind(w);
      Object.assign(w, {
        ResizeObserver: class { observe() {} unobserve() {} disconnect() {} },
        matchMedia: () => ({ matches: true }),
        setTimeout: (run: () => void, ms = 0) => wait(run, ms >= 1000 ? ms / 20 : ms),
      });
      w.addEventListener('message', (e) => sent.push(e.data?.type));
    },
  });
  t.after(() => dom.window.close());
  const drawn = () => dom.window.document.getElementById('app')!.children.length > 0;
  for (let i = 0; i < 400 && !drawn() && !sent.includes('mm.failed'); i++) await delay(50);
  // Longer than both waits before a failure, so a late report is caught too.
  await delay(600);
  return { sent, drawn: drawn() };
}

test('a map drawn in an unseen tab is not reported as broken', async (t) => {
  const { sent, drawn } = await unseen(t, extract(documentPage(t)));
  assert.ok(drawn);
  assert.ok(!sent.includes('mm.failed'));
});

test('a reader that draws nothing still reports the failure once', async (t) => {
  const { sent, drawn } = await unseen(t, '{"version":3,"format":"documents","frames":[{}],"start":0}');
  assert.ok(!drawn);
  assert.equal(sent.filter((type) => type === 'mm.failed').length, 1);
});
