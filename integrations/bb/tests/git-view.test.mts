import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { frameHtml } from '../frame.ts';

const checkedAt = '2026-03-04T05:06:07.000Z';
const hash = (id: string, length = 40) => id.padEnd(length, '0');
const clean = { staged: 0, unstaged: 0, untracked: 0 };
const repo = {
  name: 'Service',
  base: hash('a'),
  head: hash('b'),
  complete: true,
  reason: null,
  worktree: clean,
  commits: [{ sha: hash('b'), nodes: ['report', 'task'] }],
};
const note = (id: string, title: string, kind: string, state: string, x: number) => ({
  id, title, kind, state, x, y: 0, group: 'graph', by: 'Author', file: id + '.md', note: 'Text',
  freshness: 'current', uses: [], refs: [], evidence: [], blockedBy: [], sources: [],
});
const frame = {
  version: 1, format: 'notes', title: 'Map', date: 'Local', coverage: 0,
  groups: [{ id: 'graph', title: 'Project', tab: 'Project', root: 'task', focus: [0, 0, 2, 0] }],
  nodes: [
    note('report', 'Report', 'result', 'done', 0),
    note('task', 'Check', 'task', 'active', 1),
    { ...note('ask', 'Question', 'question', 'me', 2), ask: 'Continue?' },
  ],
  edges: [], threads: {}, prompts: [], missingRefs: [],
};

// Use only the bundled reader and synthetic frame data. No repository needed.
function reader(t: TestContext, ...frames: object[]) {
  return readStory(t, ['You'], ...frames);
}
function readStory(t: TestContext, roles: string[], ...frames: object[]) {
  const snapshot = JSON.stringify({ version: 2, roles, frames, start: frames.length - 1 });
  const dom = new JSDOM(frameHtml(snapshot), {
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    beforeParse(w) {
      Object.assign(w, {
        ResizeObserver: class { observe() {} unobserve() {} disconnect() {} },
        matchMedia: () => ({ matches: true }),
      });
    },
  });
  t.after(() => dom.window.close());
  const doc = dom.window.document;
  const find = (selector: string) => t.waitFor(() => {
    const element = doc.querySelector<HTMLElement>(selector);
    assert.ok(element, selector);
    return element;
  });
  const click = async (selector: string) => (await find(selector)).click();
  const text = (selector: string) => [...doc.querySelectorAll(selector)].map((e) => e.textContent.trim());
  return { doc, find, click, text };
}

test('note cards keep the recorded status and a custom label independent of selection', async (t) => {
  const nodes = frame.nodes.map(n => n.id === 'report' ? { ...n, label: 'Ready to share' } : n);
  const { find, click } = reader(t, { ...frame, nodes });
  await find('[data-card=ask] .stateMark[data-state=me][aria-label="Reply · You"]');
  await find('[data-card=report] .stateMark[data-state=done][aria-label="Ready to share"]');
  await click('[data-card=task]');
  await find('[data-card=task].chosen .stateMark[data-state=active]');
  assert.equal((await find('[data-card=report] .cardFoot')).textContent, 'Ready to share');
});

test('flat card controls follow the original edge direction and open the correct tab', async t => {
  const edges = [
    { from: 'report', to: 'task', type: 'refs', action: 'Prompted' },
    { from: 'task', to: 'ask', type: 'refs', action: 'Raised' },
  ];
  const { doc, find, click } = reader(t, { ...frame, edges });
  const task = '[data-card=task][data-tone=active]';
  await click(task + ' button[data-counter=incoming]');
  await find('[data-tab=links][aria-pressed=true]');
  await find('[data-peer=report]');
  assert.equal(doc.querySelector('[data-peer=ask]'), null);
  await click(task + ' button[data-counter=outgoing]');
  await find('[data-peer=ask]');
  assert.equal(doc.querySelector('[data-peer=report]'), null);
  await click('[data-tab=links]');
  await find('[data-peer=report]');
  assert.ok(doc.querySelector('[data-peer=ask]'));
});

test('flat maps keep full cards by default and scope semantic zoom to the open reader', async t => {
  const a = reader(t, frame);
  const b = reader(t, frame);
  const menu = '[aria-label="Other states"]';
  const toggle = '[data-tool=semantic-zoom]';
  await a.find('.canvas[data-level=near] .cardTitle');
  await a.click(menu);
  await a.click(toggle + '[aria-pressed=false]');
  await a.click(menu);
  await a.find(toggle + '[aria-pressed=true]');
  await b.click(menu);
  await b.find(toggle + '[aria-pressed=false]');
  await a.click(toggle);
  await a.find('.canvas[data-level=near] .cardMeta');
});

test('Git groups commits, prioritizes gaps and keeps overlapping file counts separate', async (t) => {
  const second = {
    ...repo, name: 'Client', base: hash('c', 64), head: hash('d', 64),
    worktree: { staged: 1, unstaged: 2, untracked: 3 },
    commits: [
      { sha: hash('d', 64), nodes: ['task'] },
      { sha: hash('e', 64), nodes: [] },
      { sha: hash('f', 64), nodes: [] },
    ],
  };
  const git = { checkedAt, repositories: [repo, second] };
  const { doc, find, click, text } = reader(t, { ...frame, git });
  const summary = await find('.gitReport > summary');
  assert.equal(doc.querySelector('.gitReport[open]'), null);
  assert.match(summary.textContent, /Unlinked · 2/);
  assert.match(summary.textContent, /Linked · 2/);
  assert.match(summary.textContent, /Working tree has changes/);
  assert.doesNotMatch(summary.textContent, /incomplete/);
  await click('.gitReport > summary');
  assert.deepEqual(text('.gitRepo strong'), ['Client', 'Service']);
  assert.deepEqual(text('.gitRepo h4 code'), ['c0000000..d0000000', 'a0000000..b0000000']);
  assert.deepEqual(text('.gitUnlinked code'), ['e0000000', 'f0000000']);
  assert.deepEqual(text('.gitCommit code'), ['d0000000', 'b0000000']);
  assert.equal((await find('.gitReport time')).getAttribute('datetime'), checkedAt);
  assert.match(text('.gitReport time')[0], /05:06:07 UTC/);
  assert.deepEqual(text('.gitWorktree span').slice(0, 3), [
    'Staged · 1', 'Unstaged · 2', 'Untracked · 3',
  ]);
  assert.match(text('.gitBody')[0], /does not confirm completion/);
});

test('Git opens linked reports, shows their other bindings and retains the reply list', async (t) => {
  const git = { checkedAt, repositories: [repo] };
  const { doc, find, click, text } = reader(t, { ...frame, git });
  await find('.gitReport');
  assert.deepEqual(text('.brief h2'), ['Question']);
  await click('[data-filter="me"]');
  await find('[data-result="ask"]');
  await click('.gitReport > summary');
  assert.deepEqual(text('.gitCommit button'), ['Report', 'Check']);
  await click('.gitCommit button');
  await find('.gitBindings');
  assert.deepEqual(text('.paperHead h2'), ['Report']);
  assert.equal(doc.querySelector('.gitReport[open]'), null);
  await find('.paperContent:focus');
  await click('[data-tab="sources"]');
  await find('.fileSources');
  await click('.gitReport > summary');
  await click('.gitReport .gitCommit button');
  await find('[data-tab="note"][aria-pressed="true"]');
  await click('.gitBindings summary');
  assert.deepEqual(text('.gitBindings .gitCommit code'), ['b0000000']);
  assert.deepEqual(text('.gitBindings .gitCommit button'), ['Check']);
  assert.equal(doc.querySelector('.gitBindings .gitWorktree'), null);
  await click('.gitBindings .gitCommit button');
  assert.deepEqual(text('.paperHead h2'), ['Check']);
  await click('.reader .back');
  assert.deepEqual(text('.paperHead h2'), ['Report']);
  await click('.reader .back');
  assert.ok(await find('[data-filter="me"][aria-pressed="true"]'));
  assert.ok(await find('[data-result="ask"]'));
});

test('flat snapshots start vertically, keep the same open note and isolate the choice per map', async t => {
  const { find, click } = reader(t, frame);
  const another = reader(t, frame);
  const down = '[aria-label="Top to bottom"][aria-pressed=true]';
  await find(down);
  await click('[data-card="task"]');
  await find('.paperHead h2');
  const card = await find('.react-flow__node[data-id="task"]');
  const original = card.style.transform;
  await click('[aria-label="Left to right"]');
  await find('[aria-label="Left to right"][aria-pressed=true]');
  await t.waitFor(() => assert.notEqual(card.style.transform, original));
  assert.equal((await find('.paperHead h2')).textContent, 'Check');
  await another.find(down);
  await click('[aria-label="Top to bottom"]');
  await t.waitFor(() => assert.equal(card.style.transform, original));
});

test('long histories use one labeled native picker and stay in sync with both arrows', async t => {
  const frames = Array.from({ length: 28 }, (_, i) => ({
    ...frame, date: i === 27 ? 'Local' : 'A long version name for a narrow panel ' + i,
  }));
  const { doc, find, click } = reader(t, ...frames);
  const select = await find('select.revisionSelector[aria-label="Version"]') as HTMLSelectElement;
  assert.equal(select.options.length, 28);
  assert.equal(select.selectedOptions[0].textContent, '28 / 28 · Local');
  assert.ok(doc.querySelector('.selectField svg[aria-hidden="true"]'));
  assert.ok(doc.querySelector('.stepNext:disabled'));
  await click('.stepPrev');
  await t.waitFor(() => assert.equal(select.title, frames[26].date));
  assert.equal(select.selectedIndex, 26);
  select.value = '0';
  select.dispatchEvent(new doc.defaultView.Event('change', { bubbles: true }));
  await find('.stepPrev:disabled');
  await click('.stepNext');
  await t.waitFor(() => assert.equal(select.selectedIndex, 1));
  assert.equal(doc.querySelectorAll('select.revisionSelector').length, 1);
});

test('a saved recipient never hides another reply or creates a person picker', async t => {
  const review = {
    ...note('choice', 'Previous decision', 'decision', 'done', 3),
    reviewer: 'person', freshness: 'review', needs: 'Owner',
    uses: [{ target: 'report', condition: 'changed', pin: hash('a') }],
  };
  const current = { ...frame, person: 'You', nodes: [...frame.nodes, review] };
  const { doc, find, click, text } = readStory(t, ['You', 'Owner'], frame, current);
  await find('.storyTop');
  assert.equal(doc.querySelectorAll('.personSwitch, [data-person], [aria-label="Whose queue"]').length, 0);
  await click('[data-filter="me"]');
  await find('[data-result="ask"]');
  assert.deepEqual(text('.resultList .rowMeta'), ['Project · Reply · You', 'Project · Reply · Owner']);
  assert.doesNotMatch(text('.filterLead')[0], /Selected|undefined/);
  await click('.stepPrev');
  await t.waitFor(() => assert.equal(doc.querySelectorAll('[data-result="choice"]').length, 0));
  assert.ok(await find('[data-result="ask"]'));
});

test('a long historic list of names leaves no selector and keeps the current addressee', async t => {
  const nodes = frame.nodes.map(n => n.id === 'ask' ? { ...n, needs: 'Editor' } : n);
  const { doc, find, text } = readStory(t, ['You', 'Writer', 'Producer', 'Owner', 'Editor'], { ...frame, nodes });
  await find('.brief h2');
  assert.equal(doc.querySelectorAll('.storyTop button, .storyTop select').length, 0);
  assert.match(text('.brief p')[0], /Editor.*Continue/);
});

test('older frames ignore Git even if supplied, and note history remains accessible', async (t) => {
  const git = { checkedAt, repositories: [repo] };
  const old = { ...frame, sha: hash('abc'), git };
  const { doc, find, click, text } = reader(t, old, { ...frame, git });
  await click('.gitReport > summary');
  await click('.gitCommit button');
  await find('.gitBindings');
  await click('[data-step="0"]');
  assert.equal(doc.querySelector('.gitReport, .gitBindings'), null);
  await click('[data-tab="sources"]');
  assert.match(text('.fileSources')[0], /Git snapshot · abc00000/);
  await click('[data-step="1"]');
  assert.ok(await find('.gitReport:not([open])'));
  const plain = reader(t, frame);
  await plain.find('.brief');
  assert.equal(plain.doc.querySelector('.gitReport, .evidenceLine'), null);
});

test('a known empty interval is distinct from an unavailable head or worktree', async (t) => {
  const empty = { ...repo, head: repo.base, commits: [] };
  const known = reader(t, { ...frame, git: { checkedAt, repositories: [empty] } });
  const totals = await known.find('.gitReport > summary');
  assert.match(totals.textContent, /Unlinked · 0.*Linked · 0.*clean/);
  assert.doesNotMatch(totals.textContent, /incomplete|unknown/);
  const missing = {
    ...repo, head: null, complete: false, reason: 'Repository unavailable.', commits: [], worktree: null,
  };
  const git = { checkedAt, repositories: [missing] };
  const { find, click, text } = reader(t, { ...frame, git });
  const summary = await find('.gitReport > summary');
  assert.match(summary.textContent, /Incomplete data/);
  assert.match(summary.textContent, /Commit count unknown/);
  assert.match(summary.textContent, /Working tree status unknown/);
  assert.doesNotMatch(summary.textContent, /clean|success|· 0/);
  await click('.gitReport > summary');
  assert.match(text('.gitBody')[0], /Repository unavailable/);
  assert.doesNotMatch(text('.gitBody')[0], /no commits/);
  const unknown = reader(t, { ...frame, git: { checkedAt, repositories: [{ ...repo, worktree: null }] } });
  assert.match((await unknown.find('.gitReport > summary')).textContent, /Incomplete data/);
  assert.match(unknown.text('.gitReport > summary')[0], /Linked · 1/);
});

test('invalid optional data does not leak raw strings, create links or invent unlinked commits', async (t) => {
  const injection = '</script><img src="https://example.invalid/leak">';
  const broken = {
    ...repo, reason: injection, worktree: { ...clean, unstaged: -1 },
    commits: [
      null,
      { sha: injection, nodes: [] },
      { sha: hash('e'), nodes: ['nonexistent-target'] },
      { sha: hash('f'), nodes: {} },
      { sha: hash('b'), nodes: ['task'], message: injection },
    ],
  };
  const git = { checkedAt: injection, repositories: [null, { ...repo, name: '/private/repo' }, broken] };
  const { doc, find, click, text } = reader(t, { ...frame, git });
  const summary = await find('.gitReport > summary');
  assert.match(summary.textContent, /Incomplete data/);
  assert.match(summary.textContent, /Unlinked · 0/);
  assert.match(summary.textContent, /Linked · 1/);
  await click('.gitReport > summary');
  assert.deepEqual(text('.gitCommit button'), ['Check']);
  assert.doesNotMatch(text('.gitReport')[0], /example.invalid|nonexistent-target|private|success/);
  assert.equal(doc.querySelector('.gitReport :is(img, a, [data-mm-source])'), null);
  await click('.jumpBrief');
  assert.deepEqual(text('.paperHead h2'), ['Question']);
});

test('hundreds of commits have bounded, independent pages in both directions', async (t) => {
  const commits = Array.from({ length: 400 }, (_, i) => ({
    sha: hash((i + 1).toString(16).padStart(8, '0')),
    nodes: i % 2 ? ['report'] : [],
  }));
  const git = {
    checkedAt,
    repositories: [
      { ...repo, commits: commits.slice(0, 200), head: commits[0].sha },
      { ...repo, name: 'Client', commits: commits.slice(200), head: commits[200].sha },
    ],
  };
  const { click, text } = reader(t, { ...frame, git });
  await click('.gitReport > summary');
  assert.match(text('.gitReport > summary')[0], /Unlinked · 200.*Linked · 200/);
  assert.ok(text('.gitReport code').length < 30);
  const first = text('.gitUnlinked code');
  await click('.gitUnlinked button[aria-label^="Next"]');
  assert.notDeepEqual(text('.gitUnlinked code'), first);
  assert.equal(text('.gitLinked code')[0], '00000002');
  await click('.gitUnlinked button[aria-label^="Back"]');
  assert.deepEqual(text('.gitUnlinked code'), first);
  await click('.gitCommit button');
  await click('.gitBindings summary');
  assert.match(text('.gitBindings summary')[0], /200/);
  assert.equal(text('.gitBindings code').length, 10);
  await click('.gitBindings button[aria-label^="Next"]');
  assert.notEqual(text('.gitBindings code')[0], '00000002');
});

test('repository and node pages keep every binding reachable without rendering the entire list', async (t) => {
  const extra = Array.from({ length: 5 }, (_, i) => note('t' + i, 'Node ' + i, 'task', 'active', 3 + i));
  const commits = [{ sha: repo.head, nodes: extra.map((n) => n.id) }];
  const repositories = ['one', 'two', 'three'].map((name) => ({ ...repo, name, commits }));
  const { click, text, find } = reader(t, {
    ...frame, nodes: [...frame.nodes, ...extra], git: { checkedAt, repositories },
  });
  await click('.gitReport > summary');
  assert.deepEqual(text('.gitRepo strong'), ['one', 'two']);
  await click('.gitReport [aria-label="Next · Repositories"]');
  assert.deepEqual(text('.gitRepo strong'), ['three']);
  const buttons = '.gitReport .gitCommit > div > button';
  assert.deepEqual(text(buttons), ['Node 0', 'Node 1', 'Node 2']);
  await click('.gitCommit [aria-label^="Next · Nodes"]');
  assert.deepEqual(text(buttons), ['Node 3', 'Node 4']);
  await click(buttons);
  await find('.gitBindings');
  assert.deepEqual(text('.paperHead h2'), ['Node 3']);
  assert.match(text('.gitBindings summary')[0], /· 3$/);
  await click('.gitBindings summary');
  await click('.gitBindings [aria-label="Next · Repositories for this node"]');
  assert.deepEqual(text('.gitBindings .gitLinked b'), ['three · 1']);
});
