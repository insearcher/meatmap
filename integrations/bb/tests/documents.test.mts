import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { cpSync, mkdtempSync, writeFileSync, readFileSync, mkdirSync, rmSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { JSDOM } from 'jsdom';
import { eventFor, frameHtml } from '../frame.ts';
import { extract, extractIndex, sources } from '../snapshot.ts';
import { lazyFixture, topicFixture } from './document-fixture.mts';

// Use the actual skill examples outside the checkout, without its dependencies.
function project(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'mm-skill-project-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const skill = join(root, 'skill');
  cpSync(join(process.cwd(), 'skills/meatmap'), skill, { recursive: true });
  const dir = join(root, 'cafe');
  const put = (file: string, data: string) => writeFileSync(join(dir, file), data);
  const run = (binary: string, args: string[], expected = 0) => {
    const proc = spawnSync(process.execPath, [join(skill, 'scripts', binary + '.mjs'), ...args], {
      cwd: root,
      env: { PATH: process.env.PATH, HOME: root, BB_THREAD_STORAGE: root },
      encoding: 'utf8',
    });
    assert.equal(proc.status, expected, proc.stderr);
    return proc.stdout;
  };
  const make = (...args: string[]) => {
    assert.match(run('make', [dir, '--name', 'cafe', ...args]), /bb meatmap show --name cafe/);
    return extract(readFileSync(join(root, 'reports/meatmap-cafe.html'), 'utf8'));
  };
  const cmd = (name: string, ...args: string[]) => run('project', [name, dir, ...args]);
  const pin = (id: string) => JSON.parse(cmd('pin', id));
  cmd('init', '--title', 'Cafe', '--id', 'cafe', '--goal', 'What should change?');
  const ref = readFileSync(join(skill, 'references/documents.md'), 'utf8');
  const [speed, price, view] = [...ref.matchAll(/\x60{3}md\n([\s\S]*?)\x60{3}/g)].map((m) => m[1]);
  put('docs/speed.md', speed);
  put('docs/price.md', price);
  const use = pin('speed');
  assert.equal(use.edition.slice(0, 12), 'a9c65b8a4f96');
  const pins = JSON.stringify([use, pin('price')]);
  put(
    'docs/overview.md',
    [
      '---',
      'id: "overview"',
      'role: "synthesis"',
      'by: "Lead"',
      'uses: ' + pins,
      'sources: ["@thread:thr_example#msg=34","@thread:thr_example#msg=0"]',
      '---',
      '# Lunch menu trade-offs',
      '',
      '## Results',
      '',
      '| Speed | Costs |',
      '| --- | --- |',
      '| Faster | Higher |',
      '',
      '![alt](https://example.invalid/img) [Read](https://example.invalid/ref)',
      '[Skip](javascript:alert(1)) [Bad](file:///note)',
      '',
      '<script>throw 1</script>',
      '',
      '## Scope',
      '',
      '- [x] Lunch only',
      '',
      'Last line.',
    ].join('\n'),
  );
  mkdirSync(join(dir, 'views'));
  put('views/main.md', view);
  return { dir, put, run, cmd, make, speed, use };
}

function render(t: TestContext, snapshot: string, before?: (w: any) => void, filePreview = false, panel = false, wide = false) {
  const doc = new JSDOM(frameHtml(snapshot, filePreview, panel), {
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    beforeParse(w) {
      before?.(w);
      Object.assign(w, {
        ResizeObserver: class {
          observe() {}
          unobserve() {}
          disconnect() {}
        },
        matchMedia: (query: string) => ({ matches: query === '(min-width: 1040px)' ? wide : !wide }),
        DOMMatrixReadOnly: class {
          m22 = 1;
        },
      });
    },
  });
  t.after(() => doc.window.close());
  const d = doc.window.document;
  const find = (s: string) =>
    t.waitFor(() => {
      const element = d.querySelector<HTMLElement>(s);
      assert.ok(element, s);
      return element;
    });
  const click = async (s: string) => (await find(s)).click();
  return { d, find, click };
}

test('project recap keeps both cards, reads only on demand and preserves native file preview', async t => {
  const { snapshot, key, model } = lazyFixture(t);
  const calls = [], files = [];
  const { d, find, click } = render(t, snapshot, w => {
    w.postMessage = (data, origin, ports) => {
      if (data.type === 'mm.preview') files.push({ ...data });
      if (data.type !== 'mm.document') return;
      calls.push({ ...data });
      const body = model.frames[data.frame].nodes.find(n => n.id === data.id).body;
      ports[0].postMessage({ status:'ready',body });
      ports[0].close();
    };
  }, true, true);
  await find('.recapToggle[aria-expanded=false]');
  assert.ok((await find('#mm-right')).inert);
  await click('.recapToggle');
  await find('#mm-right[data-open]');
  await find('[data-recap-id="answer"]');
  d.defaultView!.MessageChannel = MessageChannel;
  assert.equal(calls.length, 0);
  const canvas = d.querySelector('.react-flow');
  await click('[data-recap-id="answer"]');
  await find('.recap article h1');
  assert.match(d.querySelector('.recap article').textContent, /Current answer/);
  assert.equal(d.querySelectorAll('[data-doc][data-path=lit]').length, 2);
  assert.deepEqual(files, []);
  await click('[aria-label="Open file in BB"]');
  assert.deepEqual(files, [{ type:'mm.preview',...key(1,'answer') }]);
  await click('.recap [data-recap-id=start]');
  await find('.recap article[data-selected=start] h1');
  assert.equal(d.querySelectorAll('[data-doc][data-path=lit]').length, 1);
  await click('[data-recap-back]');
  await find('.recap article[data-selected=answer] h1');
  await click('.recapClear');
  await find('.recapFocus');
  assert.equal(d.querySelectorAll('[data-doc][data-path]').length, 0);
  await click('.recapToggle');
  await find('#mm-right[aria-hidden=true]');
  assert.ok((await find('#mm-right')).inert);
  await click('[data-doc=start]');
  await find('.recap article[data-selected=start] h1');
  assert.equal(d.querySelector('.react-flow'), canvas);
  assert.deepEqual(calls.map(c=>c.id),['answer','start','answer','start']);
});

for (const wide of [false, true]) {
  test('project sidebars share space, preserve the article and close with Escape, wide=' + wide, async t => {
    const { snapshot, model } = lazyFixture(t);
    const calls: string[] = [];
    const { click, find, d } = render(t, snapshot, w => {
      w.postMessage = (data, origin, ports) => {
        if (data.type !== 'mm.document') return;
        calls.push(data.id);
        const body = model.frames[data.frame].nodes.find(n => n.id === data.id).body;
        ports[0].postMessage({ status:'ready',body });
        ports[0].close();
      };
    }, true, true, wide);
    const canvas = await find('.react-flow');
    d.defaultView!.MessageChannel = MessageChannel;
    assert.equal(d.querySelectorAll('.slideRail[data-open], .outlineShade, .articleSheet').length, 0);
    await click('.outlineToggle');
    await find('#mm-left[data-open]');
    assert.equal(calls.length, 0);
    await click('[data-doc=answer]');
    const article = await find('#mm-right[data-open] article[data-selected=answer] h1');
    assert.equal(d.querySelectorAll('.slideRail[data-open]').length, wide ? 2 : 1);
    const body = await find('.recapBody');
    body.scrollTop = 55;
    d.defaultView!.dispatchEvent(new d.defaultView!.KeyboardEvent('keydown', { key: 'Escape' }));
    await find('#mm-right[aria-hidden=true]');
    assert.equal(d.activeElement, d.querySelector('.recapToggle'));
    assert.equal(d.querySelectorAll('.slideRail[data-open]').length, wide ? 1 : 0);
    await click('.recapToggle');
    assert.equal(await find('#mm-right[data-open] article h1'), article);
    assert.equal(body.scrollTop, 55);
    await click('.outlineToggle');
    await find(wide ? '#mm-left[aria-hidden=true]' : '#mm-left[data-open]');
    assert.equal(d.querySelectorAll('#mm-right[data-open]').length, wide ? 1 : 0);
    assert.equal(canvas, d.querySelector('.react-flow'));
    assert.deepEqual(calls, ['answer']);
  });
}

test('the project panel draws the whole tree and follows links between articles up to a heading', async t => {
  const { snapshot, model } = topicFixture(t);
  const calls: string[] = [], shown: string[] = [];
  const { click, find, d } = render(t, snapshot, w => {
    w.HTMLElement.prototype.scrollIntoView = function () { shown.push(this.textContent); };
    w.postMessage = (data, origin, ports) => {
      if (data.type !== 'mm.document') return;
      calls.push(data.id);
      ports[0].postMessage({ status: 'ready', body: model.frames[0].nodes.find(n => n.id === data.id).body });
      ports[0].close();
    };
  }, true, true);
  await click('.viewSwitch [aria-label=Tree]');
  await find('.branchWrap [data-doc=start].chosen');
  d.defaultView!.MessageChannel = MessageChannel;
  assert.deepEqual([...d.querySelectorAll<HTMLElement>('[data-doc]')].map(n => n.dataset.doc).sort(), ['plan', 'result', 'start', 'work']);
  // Nothing is folded, so there is no level to switch and no direction to choose.
  assert.equal(d.querySelector('.level, .levelTrail, .mapDirection, [data-tool=semantic-zoom]'), null);
  await click('[data-doc=start]');
  const link = await find('.recap article[data-selected=start] a');
  assert.equal(link.getAttribute('href'), '#article/plan/');
  // An address outside this map stays plain text.
  assert.equal(d.querySelectorAll('.recap article a').length, 1);
  assert.match(d.querySelector('.recap article')!.textContent!, /the removed note/);
  link.click();
  await find('.recap article[data-selected=plan] h1');
  await find('[data-doc=plan].chosen');
  await click('.recap article a');
  await find('.recap article[data-selected=result] h2');
  await t.waitFor(() => assert.deepEqual(shown, ['Scope']));
  await click('[data-recap-back]');
  await find('.recap article[data-selected=plan] h1');
  await click('[data-recap-back]');
  await find('.recap article[data-selected=start] h1');
  assert.deepEqual(calls, ['start', 'plan', 'result', 'plan', 'start']);
  assert.deepEqual(shown, ['Scope']);
  // The contents list the articles of a topic under it.
  await click('.outlineToggle');
  await click('.outlineArrow');
  assert.deepEqual([...d.querySelectorAll<HTMLElement>('.outlineName')].map(b => b.dataset.outlineId), ['', 'start', 'work', 'plan', 'result']);
  await click('[data-outline-id=result]');
  await find('[data-doc=result].chosen');
  assert.equal(d.querySelectorAll('[data-doc]').length, 4);
});

test('an article shows its pictures and opens the files and folders of the same commit', async t => {
  const { snapshot: plain, model } = topicFixture(t);
  const index = JSON.parse(plain);
  const digest = 'b'.repeat(64);
  index.frames[0].files = { 'notes/plate.png': digest, 'notes/lost.png': digest, 'data/one.txt': digest, 'data/deep/two.txt': digest };
  const body = '# Plan\n\n![Plate](#file/notes/plate.png)\n\n![](#file/notes/lost.png)\n\n![Unlisted](#file/notes/other.png)\n\n' +
    '[One](#file/data/one.txt), [everything](#file/data/), [secret](#file/.env) and ![Remote](https://example.invalid/a.png).';
  const opened: unknown[] = [];
  const { click, find, d } = render(t, JSON.stringify(index), w => {
    w.postMessage = (data, origin, ports) => {
      if (data.type === 'mm.file') opened.push({ ...data });
      if (data.type === 'mm.document') ports[0].postMessage({ status: 'ready', body: data.id === 'plan' ? body : model.frames[0].nodes.find(n => n.id === data.id).body });
      if (data.type === 'mm.picture') ports[0].postMessage(data.path === 'notes/plate.png'
        ? { status: 'ready', type: 'image/png', data: 'AA==' } : { status: 'ready', type: 'image/svg+xml', data: 'AA==' });
      ports?.[0]?.close();
    };
  }, true, true);
  await find('.starDot[data-doc=plan]');
  d.defaultView!.MessageChannel = MessageChannel;
  await click('.starDot[data-doc=plan]');
  const picture = await find('.recap .picture img');
  assert.equal(picture.getAttribute('src'), 'data:image/png;base64,AA==');
  assert.equal(picture.getAttribute('alt'), 'Plate');
  // A picture that cannot be shown keeps a link with a name. An unlisted one keeps its text.
  assert.equal((await find('a[data-file="notes/lost.png"]')).textContent, 'lost.png');
  const article = d.querySelector('.recap article')!;
  assert.match(article.textContent!, /Unlisted[\s\S]*secret and Remote\./);
  assert.equal(article.querySelectorAll('img').length, 1);
  assert.equal(article.querySelectorAll('a').length, 3);
  await click('a[data-folder="data/"]');
  assert.deepEqual([...article.querySelectorAll('.fileList a')].map(a => a.textContent), ['one.txt', 'deep/two.txt']);
  await click('.fileList a[data-file="data/deep/two.txt"]');
  await click('.picture');
  assert.deepEqual(opened, ['data/deep/two.txt', 'notes/plate.png'].map(path => ({ type: 'mm.file', project: 'sample', frame: 0, path })));
  await click('a[data-folder="data/"]');
  await t.waitFor(() => assert.equal(article.querySelector('.fileList'), null));
});

test('a map with topics opens as a star, and the keyboard walks over it', async t => {
  const { html } = topicFixture(t);
  const { click, find, d } = render(t, extract(html));
  await find('.starWrap');
  assert.equal((await find('.viewSwitch [aria-pressed=true]')).getAttribute('aria-label'), 'Star');
  const list = (selector: string) => [...d.querySelectorAll<HTMLElement>(selector)];
  await t.waitFor(() => assert.deepEqual(list('.starDot').map(n => n.dataset.doc).sort(), ['plan', 'result']));
  assert.deepEqual(list('.starHead').map(n => n.dataset.type), ['root', 'topic']);
  await click('article[data-selected=start] a');
  await find('article[data-selected=plan]');
  await find('.starDot[data-doc=plan][data-chosen]');
  await click('article a');
  await find('article[data-selected=result]');
  await find('.starDot[data-doc=result][data-chosen]');
  // Tab reaches one card, and the other keys go on from there. jsdom has no CSS.escape.
  Object.assign(d.defaultView!, { CSS: { escape: (id: string) => id } });
  const reached = () => list('.react-flow__node[tabindex="0"]').map(n => n.dataset.id);
  await t.waitFor(() => assert.deepEqual(reached(), ['result']));
  const key = (name: string) => d.activeElement!.dispatchEvent(new d.defaultView!.KeyboardEvent('keydown', { bubbles: true, key: name }));
  list('.react-flow__node[data-id=result]')[0].focus();
  key('Escape');
  await t.waitFor(() => assert.equal((d.activeElement as HTMLElement).dataset.id, 'work'));
  assert.deepEqual(reached(), ['work']);
  // The articles stand on one side of their topic.
  const names = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];
  for (const name of names) if ((d.activeElement as HTMLElement).dataset.id === 'work') {
    key(name);
    await new Promise(done => setTimeout(done, 60));
  }
  const next = (d.activeElement as HTMLElement).dataset.id;
  assert.notEqual(next, 'work');
  assert.deepEqual(reached(), [next]);
});

test('stories show a map with topics too, and its links lead from card to card', async t => {
  const { html } = topicFixture(t);
  const { click, find, d } = render(t, extract(html));
  await click('.viewSwitch [aria-label=Stories]');
  await find('.storyWrap:not(.starWrap)');
  assert.equal((await find('.viewSwitch [aria-pressed=true]')).getAttribute('aria-label'), 'Stories');
  const cards = () => [...d.querySelectorAll<HTMLElement>('.storyCard')].map(n => n.dataset.doc).sort();
  await t.waitFor(() => assert.deepEqual(cards(), ['plan', 'result']));
  await click('article[data-selected=start] a');
  await find('article[data-selected=plan]');
  await find('.storyCard[data-doc=plan][data-chosen]');
  await click('article a');
  await find('article[data-selected=result]');
  await find('.storyCard[data-doc=result][data-chosen]');
  assert.deepEqual(cards(), ['plan', 'result']);
});

test('a saved map drawn as a tree stays whole while its articles open one after another', async t => {
  const { html } = topicFixture(t);
  const { click, find, d } = render(t, extract(html));
  await click('.viewSwitch [aria-label=Tree]');
  await find('.branchWrap [data-doc=start].chosen');
  await click('article[data-selected=start] a');
  await find('article[data-selected=plan]');
  await find('[data-doc=plan].chosen');
  await click('article a');
  await find('article[data-selected=result]');
  await find('[data-doc=result].chosen');
  // The topic names its articles below the text.
  await click('[data-doc=work]');
  await find('article[data-selected=work]');
  assert.deepEqual([...d.querySelectorAll<HTMLElement>('[data-member]')].map(b => b.dataset.member), ['plan', 'result']);
  assert.equal(d.querySelectorAll('[data-doc]').length, 4);
});

test('a map without a contents page follows the window, a content-sized tab does not', async t => {
  // One folded step of a chain leaves no card that lists the topics.
  const flat = (snapshot: string) => {
    const model = JSON.parse(snapshot);
    for (const f of model.frames) f.views = f.views.filter((v: { id: string }) => v.id !== 'main:fold');
    return JSON.stringify(model);
  };
  const chain = topicFixture(t), broad = topicFixture(t, ['bread', 'menu', 'staff']);
  const pressed = async (page: ReturnType<typeof render>) =>
    (await page.find('.mapDirection [aria-pressed=true]')).getAttribute('aria-label');
  const panel = (snapshot: string, wide: boolean) => render(t, flat(snapshot), undefined, true, true, wide);
  assert.equal(await pressed(panel(broad.snapshot, true)), 'Top to bottom');
  assert.equal(await pressed(panel(broad.snapshot, false)), 'Left to right');
  assert.equal(await pressed(panel(chain.snapshot, true)), 'Left to right');
  assert.equal(await pressed(panel(chain.snapshot, false)), 'Top to bottom');
  assert.equal(await pressed(render(t, flat(extract(broad.html)), undefined, false, false, false)), 'Top to bottom');
  const page = panel(broad.snapshot, false);
  await page.click('.mapDirection [aria-label="Top to bottom"]');
  await page.find('.mapDirection [aria-label="Top to bottom"][aria-pressed=true]');
});

test('the header keeps project names and labels the mark once on the Meat Map project', async (t) => {
  const { current } = lazyFixture(t);
  for (const [title, expected] of [['Meat Map', ''], ['  Meat   Map ', ''], ['Meat Map Lab', 'Meat Map Lab'], ['Sample', 'Sample']]) {
    current.frames[0].title = title;
    const { find } = render(t, JSON.stringify(current));
    const header = await find('.mast .identity');
    assert.equal(header.textContent, expected);
    assert.equal(header.querySelectorAll('img.mark[alt="Meat Map"]').length, 1);
    assert.equal(!!header.querySelector('strong'), !!expected);
  }
});

test('one connection can explain an answer and its pin without a file request', async (t) => {
  const { index } = lazyFixture(t);
  const current = index.frames[1];
  const start = current.nodes.find((n) => n.id === 'start');
  const answer = current.nodes.find((n) => n.id === 'answer');
  answer.uses.push({ id: start.id, edition: start.revision, basis: start.basis });
  current.graph.push({ a: 'start', b: 'answer', type: 'uses', rel: 'input', edition: start.revision, txt: 'Input' });
  const edge = current.views[0].es[0];
  edge.raw.push(1);
  edge.pinned = true;
  const calls = [];
  const { d, find, click } = render(t, extractIndex(JSON.stringify(index)), (w) => {
    w.postMessage = (data) => { if (data.type === 'mm.preview' || data.type === 'mm.document') calls.push(data); };
  }, true);
  const hit = await find('.connectionHit');
  const w = d.defaultView;
  const trigger = hit.closest('.react-flow__edge');
  hit.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  assert.match((await find('[data-relation=answers]')).textContent, /Test the question/);
  assert.ok((await find('[data-relation=input]')).textContent.includes(start.revision.slice(0, 12)));
  assert.equal(d.querySelectorAll('.connection').length, 2);
  await click('[data-close]');
  await t.waitFor(() => assert.equal(d.querySelector('.dialog'), null));
  assert.equal(d.activeElement, trigger);
  trigger.dispatchEvent(new w.KeyboardEvent('keydown', { bubbles: true, key: 'Enter' }));
  await find('.connection');
  assert.equal(calls.length, 0);
});

test('a question highlights the active map without replacing the selected article or exposing later text', async t => {
  const { index } = lazyFixture(t);
  const current = index.frames[1], main = current.views[0];
  current.steps.push({ focus: 'later', label: 'Later' });
  current.nodes.push({ ...current.nodes.find(n => n.id === 'answer'), id: 'later', no: 3, step: 2 });
  main.ns.push({ id: 'later', x: Math.max(...main.ns.map(n => n.x)) + 1, y: 1 });
  current.paths = [
    { id: 'first', tag: 'Early', title: 'The question', members: ['start', 'answer'] },
    { id: 'second', tag: 'Late', title: 'The outcome', members: ['answer', 'later'] },
  ];
  const calls = [];
  const { d, find, click } = render(t, extractIndex(JSON.stringify(index)), w => {
    w.postMessage = data => {
      if (data.type === 'mm.preview' || data.type === 'mm.document') calls.push(data);
    };
  }, true);
  await click('.outlineToggle');
  await click('[data-outline-id=answer]');
  await find('.outlineToggle[aria-expanded=false]');
  const selected = await find('[data-view=main] [data-doc=answer].chosen');
  const camera = (await find('.react-flow__viewport')).style.transform;
  const choose = async (id: string) => {
    await click('[data-more]');
    await click('[data-path-id="' + id + '"]');
    await find('[data-path-active="' + id + '"]');
  };
  await choose('first');
  await find('[data-doc=later][data-path=context]');
  await find('[data-doc=start][data-path=lit]');
  await find('.react-flow__edge-path[data-path=lit]');
  await choose('second');
  await find('[data-doc=later][data-path=lit]');
  await find('[data-doc=start][data-path=context]');
  await find('.react-flow__edge-path[data-path=context]');
  assert.equal(await find('[data-view=main] [data-doc=answer].chosen[data-path=lit]'), selected);
  assert.equal(d.querySelectorAll('[data-doc]').length, 3);
  assert.equal((await find('.react-flow__viewport')).style.transform, camera);
  await click('[aria-label="Back from path"]');
  await find('[data-path-active=first]');
  await click('[data-path-clear]');
  await t.waitFor(() => assert.equal(d.querySelector('[data-path], [data-highlight], [data-path-active]'), null));
  assert.equal(d.activeElement, await find('.questionPicker'));
  assert.equal(await find('[data-doc=answer].chosen'), selected);
  assert.equal((await find('.react-flow__viewport')).style.transform, camera);
  assert.equal(calls.length, 0);

  await choose('first');
  await choose('second');
  await click('[data-more]');
  await click('[data-tool=history]');
  await click('[data-stage="1"]');
  await find('[data-step="1"]');
  assert.equal(d.querySelector('[data-doc=later], [data-path-active], [data-highlight]'), null);
  await click('[data-more]');
  await find('[data-path-id=first][aria-pressed=false]');
  assert.equal(d.querySelector('[data-path-id=second]'), null);
  assert.doesNotMatch(d.querySelector('.mmDocuments').textContent, /The outcome/);
  await click('[data-close]');
  await click('[title="Return to the latest stage"]');
  await find('[data-step="2"] [data-doc=later]');
  assert.equal(d.querySelector('[data-path-active], [data-highlight], [aria-label="Back from path"]'), null);
  assert.equal(calls.length, 0);
});

test('a connection uses only visible inputs when a stage skips an earlier array index', async (t) => {
  const { index } = lazyFixture(t);
  const current = index.frames[1];
  const main = current.views[0];
  current.steps.push({ focus: 'later', label: 'Later' });
  current.nodes.push({ ...current.nodes.find(n => n.id === 'answer'), id: 'later', no: 3, step: 2 });
  current.graph.unshift({ a: 'answer', b: 'later', type: 'refs', rel: 'follows', txt: 'Later discovery' });
  main.ns.push({ id: 'later', x: Math.max(...main.ns.map(n => n.x)) + 1, y: 1 });
  main.es[0].raw = [1];
  main.es.push({ a: 'answer', b: 'later', raw: [0], pinned: false });
  const { d, find, click } = render(t, extractIndex(JSON.stringify(index)), undefined, true);
  await click('[data-more]');
  await click('[data-tool=history]');
  await click('[data-stage="1"]');
  await t.waitFor(() => assert.equal(d.querySelectorAll('.connectionHit').length, 1));
  const hit = await find('.connectionHit');
  hit.dispatchEvent(new d.defaultView.MouseEvent('click', { bubbles: true }));
  const content = (await find('.connection')).textContent;
  assert.match(content, /Test the question/);
  assert.doesNotMatch(content, /Later discovery/);
});

test('source labels survive preview and cannot migrate to an older snapshot', async (t) => {
  const { index } = lazyFixture(t);
  const start = index.frames[1].nodes.find((n) => n.id === 'start');
  for (const bad of [{ origin: 'invented' }, { textKind: 'excerpt' }, { textKind: ['summary'] }]) {
    const invalid = structuredClone(index);
    Object.assign(invalid.frames[1].nodes[0], bad);
    assert.throws(() => extractIndex(JSON.stringify(invalid)), /invalid Meat Map index/);
  }
  Object.assign(start, { origin: 'reconstructed', textKind: 'summary' });
  const { find, click } = render(t, extractIndex(JSON.stringify(index)), undefined, true);
  const label = async () => {
    const card = await find('[data-doc=start]');
    assert.equal(card.closest('[title]'), null);
    const description = card.closest('.react-flow__node')?.getAttribute('aria-label');
    assert.ok(description);
    return description;
  };
  assert.match(await label(), /Reconstructed · Summary/);
  await click('[data-more]');
  assert.match((await find('.docMenu')).textContent, /Reconstructed · Summary/);
  await click('[data-tool=snapshots]');
  await click('[data-snapshot="0"]');
  await find('.past');
  assert.doesNotMatch(await label(), /Reconstructed|Summary/);
});

test('a phone opens an article over the same graph and restores focus on dismissal', async t => {
  const { current } = lazyFixture(t);
  const { click, find, d } = render(t, JSON.stringify(current));
  const canvas = await find('.outlineCanvas');
  const root = await find('.mmDocuments > .scroll');
  const sheet = await find('.articleSheet[data-sheet=closed]');
  assert.ok(sheet.inert);
  await click('[data-doc=answer]');
  await find('[data-sheet=peek] article[data-selected=answer]');
  assert.ok(!root.inert && !sheet.inert);
  await click('.sheetAction');
  await find('[data-sheet=full]');
  assert.ok(root.inert);
  assert.ok(d.activeElement === sheet.querySelector('.sheetAction'));
  d.defaultView!.dispatchEvent(new d.defaultView!.KeyboardEvent('keydown', { key: 'Escape' }));
  await find('[data-sheet=closed]');
  assert.ok(!root.inert && sheet.inert);
  assert.ok(d.activeElement === canvas && canvas.isConnected);
});

test('a body-only hit locates a table cell, including formatted text, without changing the article', async (t) => {
  const { current } = lazyFixture(t);
  const answer = current.frames[0].nodes.find(n => n.id === 'answer');
  answer.body = '# Answer\n\n| Check | Result |\n| --- | --- |\n| Example | O**KF** |\n';
  const { click, find, d } = render(t, JSON.stringify(current));
  await click('.outlineToggle');
  const input = await find('.documentSearch input');
  Object.getOwnPropertyDescriptor(d.defaultView.HTMLInputElement.prototype, 'value').set.call(input, 'okf');
  input.dispatchEvent(new d.defaultView.Event('input', { bubbles: true }));
  await click('.documentHit[data-open=answer]');
  assert.equal((await find('article[data-selected=answer] td[data-match]')).textContent, 'OKF');
  assert.equal(d.querySelector('td strong').textContent, 'KF');
  await click('.outlineToggle');
  assert.equal((await find('.documentSearch input')).value, '');
  await click('.outlineHead button');
  await click('[data-doc=answer]');
  await t.waitFor(() => assert.ok(!d.querySelector('td[data-match]')));
});

test('contents focuses a card in a narrow panel and only a card press opens the BB file', async (t) => {
  const { snapshot } = lazyFixture(t);
  const calls = [];
  const { find, click, d } = render(t, snapshot, (w) => {
    w.postMessage = (data) => { if (data.type === 'mm.preview' || data.type === 'mm.document') calls.push(data); };
  }, true);
  await click('.outlineToggle');
  await find('[data-outline-id=answer]');
  assert.ok(!d.querySelector('.articleSheet'));
  assert.deepEqual([...d.querySelectorAll('.outlineList li .outlineName')].map(e => e.dataset.outlineId),
    ['start', 'answer']);
  await click('[data-outline-id=answer]');
  await find('.outlineToggle[aria-expanded=false]');
  await click('.outlineToggle');
  await find('[data-outline-id=answer][aria-current]');
  await click('.outlineHead button');
  await find('#mm-left[aria-hidden=true]');
  assert.ok((await find('#mm-left')).inert);
  assert.equal(calls.length, 0);
  await click('[data-doc=answer]');
  await t.waitFor(() => assert.deepEqual(calls.map(c => [c.type, c.id]), [['mm.preview', 'answer']]));
});

test('cards distinguish a recorded status, a review warning and an unspecified state across versions', async (t) => {
  const { index } = lazyFixture(t);
  const answer = (frame: number) => index.frames[frame].nodes.find(n => n.id === 'answer');
  Object.assign(answer(1), { state: 'done', freshness: 'review' });
  answer(0).state = 'active';
  const { d, find, click } = render(t, JSON.stringify(index));
  const card = '[data-doc=answer] ';
  await find('[data-doc=answer][data-tone=review]');
  await find(card + '.stateMark[data-state=done][aria-label=Done]');
  await find(card + '.reviewMark[aria-label="Review inputs"]');
  await find(card + '.kindMark');
  assert.equal(d.querySelector('[data-doc=start] .stateMark'), null);
  await click('[data-more]');
  await click('[data-tool=snapshots]');
  await click('[data-snapshot="0"]');
  await find('[data-doc=answer][data-tone=active]');
  await find(card + '.stateMark[data-state=active][aria-label="In progress"]');
  assert.equal(d.querySelector(card + '.reviewMark'), null);
});

test('card counters open the requested links or sources without previewing a file', async t => {
  const { index } = lazyFixture(t);
  const current = index.frames[1];
  const answer = current.nodes.find(n => n.id === 'answer');
  answer.sources = ['Report', 'Source'];
  const calls = [];
  const { d, find, click } = render(t, JSON.stringify(index), w => {
    w.postMessage = data => { if (data.type === 'mm.preview') calls.push(data); };
  }, true);
  const counter = '[data-doc=answer] button[data-counter=';
  assert.equal((await find(counter + 'incoming]')).textContent, '1');
  assert.equal((await find(counter + 'sources]')).textContent, '2');
  assert.equal(d.querySelector(counter + 'outgoing]'), null);
  await click(counter + 'incoming]');
  await find('[aria-label="Incoming links"] [data-relation=answers]');
  await click('[data-close]');
  await click(counter + 'sources]');
  await find('.sourceRow');
  assert.equal(d.querySelectorAll('.sourceRow').length, 2);
  await click('[data-close]');
  await click('[data-doc=start] button[data-counter=outgoing]');
  await find('[aria-label="Outgoing links"] [data-relation=answers]');
  assert.equal(calls.length, 0);
});

test('direction survives a snapshot change without opening a file or reversing links', async (t) => {
  const { snapshot } = lazyFixture(t);
  const calls = [];
  const { d, find, click } = render(t, snapshot, (w) => {
    w.postMessage = (data) => { if (data.type === 'mm.preview') calls.push(data); };
  }, true);
  const down = '[aria-label="Top to bottom"]';
  const right = '[aria-label="Left to right"]';
  await find(down + '[aria-pressed=true]');
  await find('[data-doc=start] .react-flow__handle-bottom');
  await find('[data-doc=answer] .react-flow__handle-top');
  await click(right);
  await find('[data-doc=start] .react-flow__handle-right');
  await find('[data-doc=answer] .react-flow__handle-left');
  await click('[data-more]');
  await click('[data-tool=snapshots]');
  await click('[data-snapshot="0"]');
  await find('.past');
  await find(right + '[aria-pressed=true]');
  await click(down);
  await find('[data-doc=answer] .react-flow__handle-top');
  assert.equal(d.querySelectorAll('.mapDirection').length, 1);
  assert.equal(calls.length, 0);
});

test('native reading leaves the graph in chat and opens an exact edition only on user action', async (t) => {
  const { snapshot, key } = lazyFixture(t);
  const calls = [];
  const { d, find, click } = render(t, snapshot, (w) => {
    w.postMessage = (data) => {
      if (data.type !== 'mm.height') calls.push(JSON.parse(JSON.stringify(data)));
    };
  }, true);
  await find('[data-doc=answer]');
  assert.equal(d.querySelector('article, .articleArea, .openArticle'), null);
  assert.equal(calls.length, 0);
  await click('[data-doc=answer]');
  await click('[data-doc=answer]');
  await click('[data-more]');
  await click('[data-tool=snapshots]');
  await click('[data-snapshot="0"]');
  await find('.past');
  assert.equal(calls.length, 2);
  await click('[data-doc=answer]');
  assert.deepEqual(calls, [1, 1, 0].map((frame) => ({ type: 'mm.preview', ...key(frame) })));
  assert.equal(d.querySelector('article, .articleArea, .openArticle'), null);
});

test('graph and history stay body-free until a click, stale replies are isolated and errors can retry', async (t) => {
  const { snapshot, key, model } = lazyFixture(t);
  const calls: { input: any; port: MessagePort }[] = [];
  t.after(() => calls.forEach(({ port }) => port.close()));
  const { d, find, click } = render(t, snapshot, (w) => {
    w.postMessage = (input, _origin, ports) => {
      if (input.type === 'mm.document') calls.push({ input, port: ports[0] });
    };
  });
  const request = async (count: number, frame: number, id: string) => {
    await t.waitFor(() => assert.equal(calls.length, count));
    const { input, port } = calls[count - 1];
    assert.deepEqual({ ...input }, { type: 'mm.document', ...key(frame, id) });
    const body = model.frames[frame].nodes.find((n) => n.id === id).body;
    return (ok = true) => port.postMessage(ok ? { status: 'ready', body } : { status: 'unavailable' });
  };
  await find('[data-doc=start]');
  // The jsdom scheduler should keep its own transport.
  d.defaultView!.MessageChannel = MessageChannel;
  assert.equal(d.querySelector('article'), null);
  await click('[data-more]');
  await click('[data-tool=snapshots]');
  await click('[data-snapshot="0"]');
  await find('.past');
  assert.equal(calls.length, 0);
  await click('[data-doc="start"]');
  const late = await request(1, 0, 'start');
  await click('[data-doc="answer"]');
  const reply = await request(2, 0, 'answer');
  reply();
  await find('article h2');
  late();
  assert.match(d.querySelector('article')!.textContent, /Previous answer/);
  await click('article .checkNote');
  await find('button.openArticle');
  assert.equal(calls.length, 2);
  await click('[data-doc="answer"]');
  const fail = await request(3, 1, 'answer');
  fail(false);
  await click('article [role=alert] button');
  const retry = await request(4, 1, 'answer');
  retry();
  await find('article h2');
  assert.match(d.querySelector('article')!.textContent, /Current answer/);
  assert.doesNotMatch(d.querySelector('article')!.textContent, /original question|Previous answer/);
});

test('the skill example keeps topics distinct when the finding reverses', (t) => {
  const { dir, put, speed, use, make } = project(t);
  const timing = () => JSON.parse(make()).frames[0].nodes.find((n: { id: string }) => n.id === 'speed');
  const first = timing();
  mkdirSync(join(dir, 'editions'));
  put('editions/' + use.edition + '.md', speed);
  put('docs/speed.md', speed
    .replace('fell from eight minutes to six', 'rose from eight minutes to ten')
    .replace('saved two minutes', 'added two minutes')
    .replace('We recommend a lunch trial', 'We need more evidence before a lunch trial'));
  const revised = timing();
  for (const n of [first, revised]) {
    assert.equal(n.title, 'How does menu length affect lunch service time?');
    assert.equal(n.short, 'Lunch service time');
    assert.equal(n.tiny, 'Lunch timing');
    assert.match(n.body, /lunch queue.*ten orders/s);
    assert.match(n.body, /did not measure how long people waited/);
  }
  assert.notEqual(first.revision, revised.revision);
  assert.match(first.body, /saved two minutes/);
  assert.match(revised.body, /added two minutes/);
});

test('document skill keeps exact originals, shows conflicts behind a folded view and flags a revision', async (t) => {
  const { dir, put, run, cmd, make, speed, use } = project(t);
  run('notes', ['check', dir], 1);
  assert.equal(JSON.parse(cmd('check', '--json')).pending, false);
  mkdirSync(join(dir, 'editions'));
  put('editions/' + use.edition + '.md', speed);
  put('docs/speed.md', speed.replace('six', 'seven').replace('two minutes', 'one minute'));
  assert.equal(cmd('lookup', 'cafe/speed@a9c65b8a4f96'), speed);
  const check = JSON.parse(run('project', ['check', dir, '--json'], 2));
  assert.deepEqual(
    check.queue.map((n) => [n.id, n.freshness]),
    [['overview', 'review']],
  );
  const snapshot = make();
  assert.deepEqual([...sources(snapshot)], ['@thread:thr_example#msg=34']);
  assert.ok(!snapshot.includes('to six.'));
  const { d, find, click } = render(t, snapshot);
  await find('article[data-selected="start"]');
  assert.equal(d.querySelector('input, textarea, .dialog, .storyLibrary'), null);
  await click('[data-level=details]');
  await click('[data-doc="overview"]:not(.bundle)');
  await find('article [data-freshness=review]');
  assert.match((await find('article')).textContent, /Last line/);
  assert.equal((await find('article tbody td')).textContent, 'Faster');
  assert.equal(d.querySelectorAll('article a').length, 1);
  assert.equal((await find('article a')).getAttribute('referrerpolicy'), 'no-referrer');
  assert.equal(d.querySelector('article img,article script,article input:enabled'), null);
  await click('[data-more]');
  assert.match((await find('.docMenu code')).textContent, /^cafe\/overview@[a-f0-9]{12}$/);
  await click('[data-tool=sources]');
  assert.equal((await find('[data-mm-source]')).dataset.mmSource, '@thread:thr_example#msg=34');
  assert.equal(d.querySelectorAll('[data-mm-source]').length, 1);
  await click('[data-back]');
  await click('[data-mode="1"]');
  await find('[data-view="main:fold"]');
  assert.equal(d.querySelector('[data-doc=speed]'), null);
  await click('[data-more]');
  await click('[data-tool=links]');
  assert.match((await find('[data-relation=disputes]')).textContent, /ingredient costs/);
  assert.match((await find('[data-relation=disputes]')).textContent, /Cited edition unavailable/);
  assert.match((await find('[data-relation=disputes]')).textContent, /speed@a9c65b8a4f96/);
  assert.equal(d.querySelector('[data-relation=disputes] [data-target=speed]'), null);
  // An explicitly listed group member still opens the current article.
  await click('[data-target=speed]');
  assert.match((await find('article[data-selected=speed]')).textContent, /seven/);
  assert.ok(d.querySelector('[data-view=main]'));
  await click('[data-doc=price]');
  await click('[data-more]');
  await click('[data-tool=links]');
  const unavailable = await find('[data-relation=disputes] [data-unavailable=speed]');
  assert.match(unavailable.textContent, /Cited edition unavailable/);
  assert.doesNotMatch(unavailable.textContent, /one minute/);
  await click('[data-current=speed]');
  assert.match((await find('article[data-selected=speed]')).textContent, /seven/);
});

test('originals appear under the title, use the BB bridge and survive a fold', async (t) => {
  const { put, make } = project(t);
  const prompt = { kind: 'prompt', label: 'Initial question', ref: '@thread:thr_example#msg=81' };
  const call = { kind: 'transcript', label: 'Review notes', ref: 'https://example.org/calls#t=38' };
  put('docs/start.md', [
    '---', 'id: "start"', 'by: "Team"', 'role: "question"',
    'materials: ' + JSON.stringify([prompt, call]), '---', '# The queue', '',
  ].join('\n'));
  const snapshot = make();
  const { d, find, click } = render(t, snapshot);
  const selector = 'article h1 + nav button[data-kind=prompt]';
  assert.equal((await find(selector)).dataset.mmSource, prompt.ref);
  assert.equal(d.querySelector('article nav details[open]'), null);
  await click('article nav summary');
  assert.equal((await find('article button[data-kind=transcript]')).dataset.mmSource, call.ref);
  const known = sources(snapshot);
  const child = {} as Window;
  const action = (ref: string) => eventFor({
    source: child, origin: 'null', data: { type: 'mm.source', ref },
  } as MessageEvent, child, known);
  assert.deepEqual(action(prompt.ref), { threadId: 'thr_example', messageSeq: 81 });
  assert.deepEqual(action(call.ref), { url: call.ref });
  assert.equal(action(call.ref + '0'), null);
  // The menu lists the same originals.
  await click('[data-more]');
  await click('[data-tool=sources]');
  assert.equal((await find('.dialog nav button[data-kind=prompt]')).dataset.mmSource, prompt.ref);
  await click('[data-close]');
  await find('[data-view="main:fold"]');
  assert.equal(d.querySelector('[data-doc=speed]'), null);
  await click('[data-level=details]');
  await find('[data-doc=speed]');
  assert.equal((await find(selector)).dataset.mmSource, prompt.ref);
  const tampered = JSON.parse(snapshot);
  const record = tampered.frames[0].nodes.find((n: any) => n.id === 'start');
  record.materials[0].ref = '@thread:thr_example#msg=82';
  assert.throws(() => extract(frameHtml(JSON.stringify(tampered))), /invalid Meat Map data/);
});

test('a map with topics opens on them, Details shows every document and groups preserve source clicks', async (t) => {
  const { make } = project(t);
  const seen: string[] = [];
  const { find, click, d } = render(t, make(), (w) => {
    // jsdom cannot synthesize a trusted event. Record which click listeners
    // are reached before the dialog stops propagation. Keep isTrusted intact.
    const add = w.document.addEventListener.bind(w.document);
    w.document.addEventListener = (name, fn, options) => {
      if (name !== 'click' || typeof fn !== 'function') return add(name, fn, options);
      return add(name, function (e) {
        const address = e.target?.dataset?.mmSource;
        if (address && options === true) seen.push(address);
        return fn.call(this, e);
      }, options);
    };
  });
  await find('[data-view="main:fold"] [data-doc=start].chosen');
  assert.equal(d.querySelector('[data-doc=speed]'), null);
  await click('[data-level=details]');
  await find('[data-view=main] [data-doc=speed]');
  assert.equal(d.querySelectorAll('[data-doc]').length, 4);
  assert.equal(d.querySelector('.bundle'), null);
  await click('[data-level=overview]');
  await find('[data-view="main:fold"]');
  assert.equal(d.querySelector('[data-doc=speed]'), null);
  await click('[data-doc=overview]');
  await find('[data-doc=speed]');
  await find('[data-member=speed]');
  await click('[data-more]');
  await click('[data-tool=sources]');
  await click('button[data-mm-source]');
  assert.deepEqual(seen, ['@thread:thr_example#msg=34']);
  await click('[data-close]');
  await click('[data-level=overview]');
  await find('[data-view="main:fold"]');
  assert.equal(d.querySelector('[data-doc=speed]'), null);
});

test('a nested overview resumes the last document and the list can still request the parent level', async (t) => {
  const { put, make } = project(t);
  put('docs/cafe.md', '---\nid: "cafe"\nrole: "synthesis"\nby: "Lead"\n---\n# Cafe\n\nPlanning.');
  put('views/main.md', '---\nid: "main"\ngroups: [{"id":"cafe","members":["overview","speed","price"]}]\n---\n# Project');
  put('views/cafe.md', '---\nid: "cafe"\norder: ["cafe","overview","speed","price"]\ngroups: [{"id":"overview","members":["speed","price"]}]\n---\n# Inside');
  const { find, click, d } = render(t, make());
  await click('[data-doc=cafe].bundle');
  await click('[data-doc=overview].bundle');
  await find('[data-doc=speed]');
  await find('[data-boundary=in]');
  await find('[data-boundary=out]');
  assert.equal(d.querySelectorAll('[data-crumb]').length, 2);
  await click('.outlineToggle');
  await click('[data-outline-id=speed]');
  await find('[data-doc=speed].chosen');
  await click('[aria-label="Return to overview"]');
  await click('[data-doc=cafe].bundle');
  await find('[data-doc=speed].chosen');
  await click('.outlineToggle');
  await click('[data-outline-id="group:cafe"]');
  await find('[data-doc=overview].bundle');
  assert.equal(d.querySelectorAll('[data-crumb]').length, 1);
  assert.equal(d.querySelector('[data-doc=speed]'), null);
});

test('a fold animates the card faces without adding duplicate interactive nodes', async (t) => {
  const { put, make } = project(t);
  const view = {
    id: 'main', initial: 'overview',
    groups: [{ id: 'overview', members: ['start', 'speed', 'price'] }],
  };
  put('views/main.md', ['---', ...Object.entries(view).map(([k, v]) => k + ': ' + JSON.stringify(v)),
    '---', '# Trial', ''].join('\n'));
  const { find, click, d } = render(t, make());
  const w = d.defaultView!;
  let reduced = true;
  w.matchMedia = ((query: string) => ({
    matches: !query.includes('reduced-motion') || reduced,
  })) as typeof w.matchMedia;
  await click('[data-level=details]');
  await click('[data-level=overview]');
  await find('[data-doc=overview].bundle');
  assert.equal(d.querySelectorAll('.entering,.leaving').length, 0);
  reduced = false;
  await click('[data-doc=overview]');
  await find('[data-doc=speed].entering');
  await find('.departingCards[aria-hidden=true] .bundle.leaving');
  const article = await find('[data-doc=overview].entering');
  assert.equal(d.querySelectorAll('[data-doc]').length, 4);
  assert.equal(d.querySelectorAll('.departingCards :is([data-doc],button,.react-flow__handle)').length, 0);
  await click('[data-level=overview]');
  const cover = await find('[data-doc=overview].bundle.entering');
  assert.ok(cover !== article);
  assert.equal(d.querySelectorAll('[data-doc]').length, 1);
  await t.waitFor(() => assert.equal(d.querySelectorAll('.departingCards,.entering').length, 0));
  reduced = true;
  await click('[data-doc=overview]');
  await find('[data-doc=speed]');
  assert.equal(d.querySelectorAll('.entering,.departingCards').length, 0);
});

test('zoom only scales the chosen view until the reader opts in to semantic zoom', async (t) => {
  const { put, make } = project(t);
  const view = {
    id: 'main', initial: 'overview', startFolded: true,
    groups: [{ id: 'overview', members: ['start', 'speed', 'price'] }],
  };
  put('views/main.md', ['---', ...Object.entries(view).map(([k, v]) => k + ': ' + JSON.stringify(v)),
    '---', '# Trial', ''].join('\n'));
  const { find, click, d } = render(t, make());
  const pane = await find('.react-flow__pane');
  const wheel = async (x: number, deltaY: number) => {
    pane.dispatchEvent(new d.defaultView!.WheelEvent('wheel', {
      bubbles: true, cancelable: true, ctrlKey: true, clientX: x, clientY: 70, deltaY,
    }));
    // d3 ends the gesture after 150 ms without another wheel event.
    await new Promise((resolve) => setTimeout(resolve, 240));
  };
  await click('[data-level=details]');
  await find('[data-view=main] [data-doc=overview].chosen');
  const all = [...d.querySelectorAll('[data-doc]')].map(e => e.textContent);
  assert.equal(all.length, 4);
  await wheel(350, 1100);
  assert.deepEqual([...d.querySelectorAll('[data-doc]')].map(e => e.textContent), all);
  assert.equal(d.querySelector('.mini'), null);
  await click('[data-level=overview]');
  await find('[data-doc=overview].bundle');
  await wheel(350, -120);
  assert.equal(d.querySelector('[data-doc=speed]'), null);
  await click('[data-level=details]');
  await find('[data-doc=speed]');
  const toggle = '[data-tool=semantic-zoom]';
  await click('[data-more]');
  await click(toggle + '[aria-pressed=false]');
  await find('[data-view="main:fold"]');
  await wheel(30, -40);
  assert.equal(d.querySelector('[data-doc=speed]'), null);
  await wheel(350, -120);
  await find('[data-doc=speed]');
  await find('[data-doc=start].chosen');
  await wheel(350, 1100);
  await find('[data-view="main:fold"]');
  assert.equal(d.querySelector('[data-doc=speed]'), null);
  await click('[data-more]');
  await click(toggle + '[aria-pressed=true]');
  await find('[data-view=main] [data-doc=speed]');
  await click('[data-level=overview]');
  await click('[data-doc=overview]');
  await find('[data-doc=speed]');
  await wheel(350, 1100);
  assert.ok(d.querySelector('[data-doc=speed]'));
});

test('links and inputs open their exact historical article when included', async (t) => {
  const { dir, cmd, make, put, speed, use } = project(t);
  const git = (...args: string[]) => execFileSync('git', [
    '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid',
    '-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args,
  ], { cwd: dir, stdio: 'pipe', encoding: 'utf8' }).trim();
  git('init', '-q');
  git('add', 'project.md', 'docs', 'views');
  git('commit', '-qm', 'Initial timing');
  const first = JSON.parse(cmd('manifest', '--json'));
  const proof = JSON.parse(cmd('manifest', '--expect', first.digest, '--commit', git('rev-parse', 'HEAD'), '--json'));
  assert(proof.matches && proof.committed);
  mkdirSync(join(dir, 'editions'));
  put('editions/' + use.edition + '.md', speed);
  put('docs/speed.md', speed.replace('six', 'seven').replace('two minutes', 'one minute'));
  git('add', 'docs', 'editions');
  git('commit', '-qm', 'Corrected timing');
  const snapshot = make('--history', '2');
  const { find, click } = render(t, snapshot);
  await click('[data-level=details]');
  for (const [id, selector] of [
    ['price', '[data-relation=disputes] [data-target=speed]'],
    ['overview', '[data-target=speed]'],
  ]) {
    await click('[data-doc="' + id + '"]');
    await click('[data-more]');
    await click('[data-tool=links]');
    const target = await find(selector);
    assert.match(target.textContent, /How does menu length affect lunch service time/);
    assert.equal(target.dataset.edition, use.edition);
    await click(selector);
    const prior = await find('article[data-edition="' + use.edition + '"]');
    assert.match(prior.textContent, /to six/);
    await click('article .checkNote');
    assert.match((await find('article[data-selected=speed]:not([data-edition="' + use.edition + '"])')).textContent, /to seven/);
  }
});

test('rejects invalid document frames before mounting the reader', (t) => {
  const snapshot = project(t).make();
  for (const change of [
    (f) => (f.nodes[0].body = {}),
    (f) => (f.nodes[0].revision = 'short'),
    (f) => (f.steps[0].focus = 'missing'),
    (f) => (f.nodes[0].sources = [123]),
    (f) => (f.graph[0].b = 'missing'),
    (f) => f.views[0].es[0].raw.push(999),
    (f) => (f.views[0].es[0].raw = []),
    (f) => (f.views[0].es[0].undirected = true),
    (f) => (f.views[0].es[0].via = [[0.7, 0], [0.5, 1]]),
    (f) => {
      const { ns, es } = f.views[0];
      const x = ns.find((n: any) => n.id === es[0].a).x;
      ns.find((n: any) => n.id === es[0].b).x = x + 0.05;
    },
    (f) => (f.views[0].ns[0].x = '10'),
    (f) => (f.views[1].internal = []),
    (f) => f.views[1].groups[0].members.push('start'),
    (f) => (f.git = { repositories: [] }),
  ] as ((f: any) => void)[]) {
    const m = JSON.parse(snapshot);
    change(m.frames[0]);
    assert.throws(() => extract(frameHtml(JSON.stringify(m))), /invalid/);
  }
});

test('Git history and reconstructed steps have independent scopes and navigation', async (t) => {
  const base = JSON.parse(project(t).make());
  const frame = base.frames[0];
  const first = structuredClone(frame);
  first.sha = 'f'.repeat(40);
  first.label = 'First';
  frame.steps = [
    { label: 'Question', focus: 'start', src: '@thread:thr_example#msg=99' },
    { label: 'Reports', focus: 'speed' },
  ];
  for (const n of frame.nodes) if (n.id !== 'start') n.step = 2;
  frame.git = {
    checkedAt: '2026-03-04T05:06:07.000Z',
    repositories: [
      {
        name: 'Service',
        base: 'a'.repeat(40),
        head: 'b'.repeat(40),
        complete: true,
        reason: null,
        commits: [{ sha: 'b'.repeat(40), nodes: ['speed'] }],
        worktree: { staged: 0, unstaged: 0, untracked: 0 },
      },
    ],
  };
  const snapshot = extract(frameHtml(JSON.stringify({ ...base, frames: [first, frame], start: 1 })));
  assert.ok(sources(snapshot).has('@thread:thr_example#msg=99'));
  const { d, find, click } = render(t, snapshot);
  await click('[data-more]');
  await click('.gitReport summary');
  await click('.gitCommit button');
  await find('[data-selected=speed]');
  await click('[data-more]');
  await click('[data-tool=history]');
  await click('[data-stage="1"]');
  await find('[data-step="1"]');
  await click('[data-more]');
  await find('[data-tool=sources]');
  assert.equal(d.querySelector('.gitReport, [data-doc=speed]'), null);
  await click('[data-tool=sources]');
  assert.equal((await find('[data-mm-source]')).dataset.mmSource, '@thread:thr_example#msg=99');
  await click('[data-back]');
  await click('[data-tool=snapshots]');
  await click('[data-snapshot="0"]');
  await find('.past');
  await click('[data-more]');
  await find('[data-tool=snapshots]');
  assert.equal(d.querySelector('.gitReport, [data-tool=history]'), null);
});

test('the tree draws its branches and shows other links only when a card is pointed at', async t => {
  const { snapshot } = topicFixture(t, ['bread'], 'plan');
  const { d, find, click } = render(t, snapshot, undefined, true, true, true);
  await click('.viewSwitch [aria-label=Tree]');
  await find('.branchWrap [data-doc=work]');
  const lines = () => [...d.querySelectorAll('.react-flow__edge-path')].map(e => e.getAttribute('data-line')).sort();
  const node = (id: string) => d.querySelector('.react-flow__node[data-id="' + id + '"]')!;
  const send = (type: string, id: string) => node(id).dispatchEvent(
    new d.defaultView!.MouseEvent(type, { bubbles: true, relatedTarget: d.body }));
  const branches = ['start bread', 'start work', 'work plan', 'work result'];
  await t.waitFor(() => assert.deepEqual(lines(), branches));
  send('mouseover', 'bread');
  await t.waitFor(() => assert.deepEqual(lines(), [...branches, 'plan bread'].sort()));
  await find('.react-flow__node[data-id=plan] .related');
  send('mouseout', 'bread');
  await t.waitFor(() => assert.deepEqual(lines(), branches));
});
