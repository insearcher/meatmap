import test from 'node:test';
import assert from 'node:assert/strict';
import { document, pack, parseProject, pin, project, resolve } from '../core/documents.mjs';

const doc = (id, fields = {}, body = '# ' + id + '\n\nDocument body.') =>
  document(pack({ id, role: 'report', by: 'author', ...fields }, body));
const manifest = (more = {}) => pack({ schema: 'meatmap/1', id: 'cafe', ...more }, '# Cafe');
const files = (...docs) =>
  new Map([['project.md', manifest()], ...docs.map((d) => ['docs/' + d.id + '.md', d.md])]);
const keep = (f, d) => f.set('editions/' + d.revision + '.md', d.md);
const view = (fields, id = 'main') => pack({ id, ...fields }, '# Menu');
const event = (step, focus, more = {}) =>
  pack({ step, focus, origin: 'reconstructed', ...more }, '# Stage ' + step);
const link = (from, more = {}) => ({ from, rel: 'objects', why: 'Speed cannot cover the costs.', ...more });
const fakePin = (id) => ({ id, edition: '1'.repeat(64), basis: '2'.repeat(64) });

test('a summary changes the reviewed basis and requires actual text', () => {
  const original = doc('a', { textKind: 'original' });
  const summary = doc('a', { textKind: 'summary' });
  const review = doc('b', { uses: [pin(original)] });
  assert.notEqual(original.basis, summary.basis);
  assert.equal(parseProject(keep(files(summary, review), original)).status.get('b'), 'review');
  for (const textKind of ['recorded', 'excerpt', '', null, ['original']])
    assert.throws(() => doc('a', { textKind }), /Invalid text kind/);
  const materials = [{ kind: 'link', label: 'Meeting', ref: 'https://example.org/meeting' }];
  assert.throws(() => doc('a', { textKind: 'original', materials }, '# Link'), /missing text/);
  assert.equal(doc('a', { materials }, '# Link').textKind, undefined);
});

test('minimal project, a single current frame and full Markdown after the heading', () => {
  const b = doc('b', { tiny: 'B' });
  const a = doc('a', { short: 'Time' }, '# Service\n\n    code\n\n## Results\n\n- 5 minutes');
  const f = files(b, a);
  const original = [...f];
  const p = parseProject(f);
  assert.deepEqual([...f], original);
  assert.equal(p.key, 'cafe');
  assert.equal(p.title, 'Cafe');
  assert.deepEqual(p.by.get('a'), a);
  assert.equal(a.note, '    code\n\n## Results\n\n- 5 minutes');
  assert.equal(a.step, 1);
  assert.deepEqual([a.sources, a.links, a.uses, p.archive], [[], [], [], []]);
  assert.deepEqual(p.steps, [{ focus: 'a', label: 'Cafe' }]);
  assert.equal(p.main, p.views[0]);
  assert.deepEqual(p.main.order, ['a', 'b']);
  assert.equal(p.main.labels.a.short, 'Time');
  assert.equal(p.main.labels.b.tiny, 'B');
  assert.deepEqual([...p.status.values()], ['current', 'current']);
});

test('a topic can point to an exact message without copying the conversation', () => {
  const prompt = { kind: 'prompt', label: 'Original request', ref: '@thread:thr_sample#msg=57' };
  const meeting = { kind: 'meeting', label: 'Review', ref: 'https://example.org/review#t=21' };
  const original = doc('topic', { materials: [prompt, meeting], sources: [meeting.ref, 'log'] }, '# Review');
  assert.equal(original.note, '');
  assert.deepEqual(original.sources, [prompt.ref, meeting.ref, 'log']);
  const decision = doc('decision', { uses: [pin(original)] });
  const update = (patch) => doc('topic', { materials: [{ ...prompt, ...patch }, meeting] }, '# Review');
  const relabel = update({ label: 'Question' });
  assert.notEqual(relabel.revision, original.revision);
  assert.equal(relabel.basis, original.basis);
  const corrected = update({ ref: '@thread:thr_sample#msg=75' });
  const project = parseProject(keep(files(corrected, decision), original));
  assert.equal(project.status.get('decision'), 'review');
  assert.deepEqual(project.archive[0].materials, [prompt, meeting]);
  assert.throws(() => doc('topic', { sources: ['log'] }, '# Empty'), /identity or body/);
});

test('materials require a label, a kind and a unique safe reference', () => {
  const m = { kind: 'reply', label: 'Answer', ref: '@thread:thr_sample#msg=9' };
  for (const materials of [
    true, [], [null], [m, m], [{ ...m, label: '' }], [{ ...m, kind: 'video' }],
    [{ ...m, kind: 'transcript' }], [{ ...m, extra: true }],
    ...['@thread:thr_sample#msg=0', '@thread:thr_sample', 'https://a:b@example.org',
      'javascript:alert(1)', 'https://a b', 'file:///local', 'https://', ['https://example.org']]
      .map((ref) => [{ ...m, ref }]),
  ]) assert.throws(() => doc('bad', { materials }), /Invalid document materials/);
});

test('legacy byte and basis hashes, line endings and metadata-only changes', () => {
  const a = doc('a', { by: 'staff-1', sources: ['s'], step: 1, links: [] }, '# Time\n\nObservations.');
  assert.deepEqual(pin(a), {
    id: 'a',
    edition: 'b4c0bbbe9dd36ed8b8ac6c6599c0161cef2bb5fa64045763f3894701272db5d7',
    basis: '6b3086a1af9cd739614bf11f9818e7d23fec8a1dffbd4bf80777a78eb117330b',
  });
  const reordered = document(a.md.replace('role: "report"\nby: "staff-1"', 'by: "staff-1"\nrole: "report"'));
  assert.equal(reordered.revision, '33c595d4f07b619dcc671affbe7518d62f1daf7f57bf3c64d1eebd77d5c58f62');
  const meta = doc(
    'a',
    {
      by: 'editor',
      state: 'done',
      step: 2,
      short: 'Outcome',
      links: [link('b')],
      sources: ['z'],
    },
    '# Time\n\nObservations.',
  );
  for (const other of [reordered, meta, document(a.md.replaceAll('\n', '\r\n')), document(a.md + '\n')]) {
    assert.notEqual(other.revision, a.revision);
    assert.equal(other.basis, a.basis);
  }
  assert.notEqual(document(a.md.replace('# Time', '# Deadline')).basis, a.basis);
  assert.notEqual(document(a.md.replace('"report"', '"idea"')).basis, a.basis);
  const uses = [pin(a), pin(doc('b'))];
  assert.equal(doc('c', { uses }).basis, doc('c', { uses: [...uses].reverse() }).basis);
  assert.notEqual(doc('c', { uses }).basis, doc('c', { uses: [pin(a)] }).basis);
});

test('cafe: exact sources, review one hop at a time, original decision and independent branch survive', () => {
  const task = doc('measure', { role: 'task' });
  const a = doc('a', { by: 'researcher-a' }, '# Service\n\nFaster by 4 minutes.');
  const b = doc(
    'b',
    { by: 'researcher-b', links: [link('a', { edition: a.revision })] },
    '# Price\n\nIngredient costs rose.',
  );
  const summary = (source, note = 'Faster but more expensive.') =>
    doc('c', { role: 'synthesis', by: 'editor', uses: [pin(source), pin(b)] }, '# Overview\n\n' + note);
  const c = summary(a);
  const idea = doc('trial', { role: 'idea', uses: [pin(c)] });
  const decision = doc('choice', { role: 'decision', by: 'owner', state: 'done', uses: [pin(idea)] });
  const f = files(task, a, b, c, idea, decision, doc('lighting', { role: 'topic' }));
  assert.ok([...parseProject(f).status.values()].every((s) => s === 'current'));
  const corrected = document(a.md.replace('4 minutes', '1 minute'));
  keep(f, a).set('docs/a.md', corrected.md);
  const p = parseProject(f);
  assert.equal(p.status.get('c'), 'review');
  assert.equal(p.status.get('trial'), 'blocked');
  assert.equal(p.status.get('choice'), 'blocked');
  assert.equal(p.status.get('lighting'), 'current');
  assert.equal(p.status.get('b'), 'current');
  assert.deepEqual(resolve(p, 'cafe/a@' + a.revision.slice(0, 12)), { doc: a, current: false });
  assert.deepEqual(resolve(p, 'cafe/a@' + corrected.revision), { doc: corrected, current: true });
  const confirmed = summary(corrected);
  assert.equal(confirmed.basis, c.basis);
  keep(f, c).set('docs/c.md', confirmed.md);
  assert.ok([...parseProject(f).status.values()].every((s) => s === 'current'));
  const revised = summary(corrected, 'Only saves time during peak hours.');
  f.set('docs/c.md', revised.md);
  f.set('docs/alternative.md', doc('alternative', { uses: [pin(corrected), pin(b)] }).md);
  const result = parseProject(f);
  assert.equal(result.status.get('trial'), 'review');
  assert.equal(result.status.get('choice'), 'blocked');
  assert.equal(result.status.get('alternative'), 'current');
  assert.deepEqual(result.by.get('choice'), decision);
  assert.deepEqual(result.by.get('b').links, b.links);
});

test('an absent pinned edition is missing even when current content has the same basis', () => {
  const a = doc('a');
  const update = doc('a', { state: 'done' });
  const b = doc('b', { uses: [pin(a)] });
  const c = doc('c', { uses: [pin(b)] });
  const f = files(update, b, c);
  assert.equal(parseProject(f).status.get('b'), 'missing');
  assert.equal(parseProject(f).status.get('c'), 'blocked');
  keep(f, a);
  assert.equal(parseProject(f).status.get('b'), 'current');
  assert.equal(parseProject(f).status.get('c'), 'current');
  f.set('editions/' + a.revision + '.md', a.md + ' ');
  assert.throws(() => parseProject(f), /archived hash/);
});

test('pins belong to their exact document and basis, including archived context', () => {
  const a = doc('a');
  const b = doc('b');
  for (const fields of [
    { uses: [{ ...pin(a), id: 'b' }] },
    { uses: [{ ...pin(a), basis: b.basis }] },
    { links: [link('b', { edition: a.revision })] },
    { links: [link('a', { edition: '0'.repeat(64) })] },
    { links: [link('unknown')] },
    { uses: [fakePin('unknown')] },
  ])
    assert.throws(() => parseProject(files(a, b, doc('c', fields))));
  const c = doc('c', { links: [link('a')], uses: [pin(a)] });
  assert.equal(parseProject(files(a, c)).status.get('c'), 'current');
});

test('exact addresses reject unknown prefixes, ambiguous prefixes and cross-project references', () => {
  const a = doc('a');
  const p = parseProject(files(a));
  for (const address of [
    'other/a@' + a.revision,
    'cafe/b@' + a.revision,
    'cafe/a@' + a.revision.slice(0, 11),
    'cafe/a@' + a.revision.slice(0, 13),
    'cafe/../a@' + a.revision,
    'cafe/a@' + '1'.repeat(64),
    null,
  ]) {
    assert.throws(() => resolve(p, address));
  }
  const prefix = a.revision.slice(0, 12);
  // Construct a colliding index directly without searching for hash collisions.
  const second = { ...a, revision: prefix + '1'.repeat(52) };
  assert.throws(() => resolve({ ...p, archive: [second] }, 'cafe/a@' + prefix), /ambiguous/);
  assert.equal(resolve({ ...p, archive: [second] }, 'cafe/a@' + a.revision).doc.revision, a.revision);
});

test('typed headers fail closed on duplicate or malformed values without echoing private input', () => {
  const a = doc('a').md;
  for (const md of [
    a.replace('author', 'private" invalid'),
    a.replace('by:', 'by: "private"\nby:'),
    a.replace('by:', 'private: 1\nby:'),
    a.replace('by:', 'links: [{"from":"private","fr\\u006fm":"b","rel":"x","why":"x"}]\nby:'),
    a.replace('by:', 'links: [null]\nby:'),
    a.replace('by:', 'uses: ["private"]\nby:'),
    a.replace('by:', 'uses: [{"id":"a","private":true}]\nby:'),
    a + '\n<<<<<<< private\n',
    a + '\0',
    '# private',
  ]) {
    assert.throws(
      () => document(md),
      (e) => e.constructor === Error && !e.message.includes('private'),
    );
  }
  const special = link('a', { why: 'Brackets } { and "field": [":"] \\ \n' });
  assert.deepEqual(doc('b', { links: [special] }).links, [special]);
});

test('reject invalid IDs, roles, fields, duplicate edges, self links and non-positive stages', () => {
  for (const fields of [
    { id: 'A' },
    { id: 'constructor' },
    { id: 'x'.repeat(82) },
    { by: ' ' },
    { role: 'note' },
    { state: 'review' },
    { step: 0 },
    { step: 1.5 },
    { sources: ['a', 'a'] },
    { sources: [1] },
    { links: [link('b'), link('b')] },
    { links: [link('a')] },
    { links: [link('b', { why: '' })] },
    { uses: [fakePin('b'), fakePin('b')] },
    { uses: [fakePin('a')] },
    { uses: [{ id: 'b' }] },
    { tiny: [] },
    { short: ' ' },
    { supersedes: 'b' },
  ])
    assert.throws(() => doc('a', fields));
  assert.throws(() => doc('a', {}, '# Title only'));
  assert.equal(doc('a'.repeat(81)).id.length, 81);
});

test('relative file names and declared IDs are canonical and cannot alias another path', () => {
  const a = doc('a');
  for (const key of [
    '../docs/a.md',
    '/docs/a.md',
    'docs\\a.md',
    'docs//a.md',
    'docs/b.md',
    'docs/A.md',
    'docs/a.MD',
    'extra.md',
    'editions/abc.md',
    'views/main.md',
    'events/0.md',
  ]) {
    assert.throws(() => parseProject(files(a).set(key, a.md)));
  }
  assert.throws(() => parseProject(files()));
  assert.throws(() => parseProject(files(a).set('project.md', manifest({ schema: 'unknown' }))));
  assert.throws(() => parseProject(files(a).set('project.md', manifest({ id: '../cafe' }))));
});

test('context cycles are allowed, dependencies and decision succession are acyclic', () => {
  const a = doc('a', { links: [link('b')] });
  const b = doc('b', { links: [link('a')] });
  assert.equal(parseProject(files(a, b)).status.get('a'), 'current');
  const dep = (k, parent) => doc(k, { uses: [fakePin(parent)] });
  assert.throws(() => parseProject(files(dep('a', 'b'), dep('b', 'a'))), /cycle/);
  const choice = (k, supersedes) => doc(k, { role: 'decision', supersedes });
  assert.throws(() => parseProject(files(choice('a', 'b'), choice('b', 'a'))), /cycle/);
  assert.throws(() => parseProject(files(a, choice('b', 'a'))), /predecessor/);
  const original = doc('a', { role: 'decision' });
  assert.equal(parseProject(files(original, choice('b', 'a'))).by.get('b').supersedes, 'a');
});

test('reconstruction validates stages, numeric order, focus, predecessor and future inputs', () => {
  const a = doc('a', { step: 2, role: 'decision' });
  const b = doc('b');
  const stage = (...docs) =>
    files(...docs)
      .set('events/02.md', event(2, 'a'))
      .set('events/01.md', event(1, 'b'));
  const p = parseProject(stage(a, b));
  assert.deepEqual(
    p.steps.map((s) => [s.focus, s.label]),
    [
      ['b', 'Stage 1'],
      ['a', 'Stage 2'],
    ],
  );
  assert.deepEqual(p.main.order, ['b', 'a']);
  assert.throws(() => parseProject(stage(a, b).set('events/1.md', event(1, 'b'))));
  assert.throws(() => parseProject(stage(a, b).set('events/01.md', event(1, 'a'))));
  assert.throws(() => parseProject(stage(a, b).set('events/02.md', event(2, 'b', { origin: 'recorded' }))));
  assert.throws(() => parseProject(files(a, b).set('events/01.md', event(1, 'b'))));
  for (const fields of [{ links: [link('a')] }, { uses: [pin(a)] }, { role: 'decision', supersedes: 'a' }])
    assert.throws(() => parseProject(stage(a, doc('b', fields))));
  const early = doc('a', { role: 'decision' });
  assert.throws(() => parseProject(keep(stage(early, doc('b', { uses: [pin(a)] })), a)), /Future edition/);
  assert.throws(
    () =>
      parseProject(
        keep(
          stage(
            early,
            doc('b', {
              links: [link('a', { edition: a.revision })],
            }),
          ),
          a,
        ),
      ),
    /context edition/,
  );
});

test('lab/1 accepts arbitrary project IDs and multiple overviews, preserving source and event metadata', () => {
  const cfg = { schema: 'mm-lab/1', id: 'kiosk', origin: 'reconstructed', day: { x: 'Day one' } };
  const make = (k, role = 'report') => doc(k, { role, step: 1, sources: ['x'] });
  const groups = [
    { id: 'first', members: ['a', 'b'] },
    { id: 'second', members: ['c', 'd'] },
  ];
  const f = files(
    make('d'),
    make('c'),
    make('b'),
    make('a'),
    make('first', 'synthesis'),
    make('second', 'synthesis'),
  )
    .set('project.md', manifest(cfg))
    .set('events/01.md', event(1, 'a', { src: 'x', title: 'Start', date: 'Day 1' }))
    .set('views/main.md', view({ initial: 'b', groups, order: ['b', 'a'] }));
  const p = parseProject(f);
  assert.equal(p.key, 'kiosk');
  assert.equal(p.steps[0].label, 'Start');
  assert.deepEqual(p.main.order, ['b', 'a', 'c', 'd']);
  assert.equal(p.main.initial, 'b');
  assert.deepEqual(p.main.groups, groups);
  assert.deepEqual(p.by.get('a').sources, ['x']);
  f.set('project.md', manifest({ ...cfg, day: {} }));
  assert.throws(() => parseProject(f), /source/);
});

test('main adds omitted documents by step then ID, other views keep a precise selection and labels', () => {
  const f = files(doc('b', { step: 2 }), doc('a', { step: 2 }), doc('c'), doc('d', { tiny: 'D' }))
    .set('events/01.md', event(1, 'c'))
    .set('events/02.md', event(2, 'b'))
    .set('views/main.md', view({ order: ['d'] }))
    .set('views/cost.md', view({ order: ['d', 'a'], labels: { d: { short: 'Price' } } }, 'cost'));
  const p = parseProject(f);
  const side = p.views.find((v) => v.id === 'cost');
  assert.deepEqual(p.main.order, ['d', 'c', 'a', 'b']);
  assert.deepEqual(side.order, ['d', 'a']);
  assert.deepEqual(side.labels.d, { short: 'Price', tiny: 'D' });
  assert.equal(p.main.labels.d.short, 'd');
  assert.deepEqual(parseProject(new Map([...f].reverse())), p);
  for (const bad of [
    { initial: 'b' },
    { labels: { a: { tiny: 3 } } },
    { labels: { c: { short: 'X' } } },
    { order: ['a', 'unknown'] },
    { order: ['a', 'a'] },
    { order: [] },
  ]) {
    f.set('views/cost.md', view({ order: ['a'], ...bad }, 'cost'));
    assert.throws(() => parseProject(f));
  }
});

test('views reject overlapping groups, future members, invalid summaries and projected cycles', () => {
  const a = doc('a');
  const b = doc('b', { uses: [pin(a)] });
  const c = doc('c', { uses: [pin(b)] });
  const s = doc('s', { role: 'synthesis' });
  const t = doc('t', { role: 'synthesis' });
  const g = { id: 's', members: ['a', 'b'] };
  const read = (groups, more = {}) =>
    parseProject(files(a, b, c, s, t).set('views/main.md', view({ groups, ...more })));
  assert.deepEqual(read([g]).main.order, ['a', 'b', 'c', 't']);
  assert.deepEqual(read([g], { order: ['s'] }).main.order, ['s', 'a', 'b', 'c', 't']);
  assert.throws(() => read([{ id: 's', members: ['a', 'c'] }]), /Projected dependency cycle/);
  for (const groups of [
    [g, g],
    [g, { id: 't', members: ['b', 'c'] }],
    [{ id: 'a', members: ['b', 'c'] }],
    [{ id: 's', members: ['a', 'a'] }],
    [{ id: 's', members: ['a', 's'] }],
    [{ id: 's', members: ['a'] }],
    [{ id: 's', members: ['a', 'absent'] }],
  ])
    assert.throws(() => read(groups));
  assert.throws(
    () =>
      parseProject(
        files(a, doc('b', { step: 2 }), s)
          .set('events/01.md', event(1, 'a'))
          .set('events/02.md', event(2, 'b'))
          .set('views/main.md', view({ groups: [g] })),
      ),
    /future overview/,
  );
});

test('folding preserves internal objections, direction, separate relations and each raw edge exactly once', () => {
  const groups = [{ id: 's', members: ['a', 'b'] }];
  const edges = [
    { a: 'a', b: 'b', type: 'objects' },
    { a: 'a', b: 'x', type: 'refs', rel: 'objects' },
    { a: 'b', b: 'x', type: 'refs', rel: 'supports' },
    { a: 'x', b: 'a', type: 'objects' },
    { a: 'a', b: 'x', type: 'uses' },
    { a: 'b', b: 'x', type: 'uses' },
  ];
  const p = project(['a', 'b', 'x'], edges, groups);
  assert.deepEqual(p.ids, ['s', 'x']);
  assert.deepEqual(p.internal, [{ group: 's', raw: 0 }]);
  assert.deepEqual(p.edges, [
    { from: 's', to: 'x', type: 'refs', rel: 'objects', raw: [1] },
    { from: 's', to: 'x', type: 'refs', rel: 'supports', raw: [2] },
    { from: 'x', to: 's', type: 'objects', raw: [3] },
    { from: 's', to: 'x', type: 'uses', raw: [4, 5] },
  ]);
  assert.deepEqual([...p.internal.map((e) => e.raw), ...p.edges.flatMap((e) => e.raw)], [0, 1, 2, 3, 4, 5]);
  assert.throws(() => project(['a', 'b'], [{ a: 'a', b: 'absent' }]));
  assert.throws(() => project(['a', 'a'], []));
  assert.throws(() => project(['a', 'b', 's'], [], groups), /Ambiguous group/);
  assert.throws(
    () =>
      project(
        ['a', 'b'],
        [
          { a: 'a', b: 'b', type: 'uses' },
          { a: 'b', b: 'a', type: 'uses' },
        ],
        groups,
      ),
    /cycle/,
  );
});

test('historical pins validate any available targets without requiring a complete archive', () => {
  const a = doc('a');
  const current = doc('b');
  const past = doc('b', { uses: [{ ...pin(a), basis: 'a'.repeat(64) }] });
  const f = keep(files(current), past);
  assert.deepEqual(parseProject(f).archive, [past]);
  f.set('docs/a.md', a.md);
  assert.throws(() => parseProject(f), /digest mismatch/);
  const oldLink = doc('c', { links: [link('b', { edition: a.revision })] });
  assert.throws(() => parseProject(keep(files(a, current), oldLink)), /context edition/);
});

test('folding several groups partitions every edge without changing the source arrays', () => {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
  const groups = [
    { id: 's', members: ['a', 'b'] },
    { id: 't', members: ['c', 'd'] },
  ];
  const types = ['objects', 'supports', 'refs'];
  const edges = ids.flatMap((a) =>
    ids.filter((b) => b !== a).flatMap((b) => types.map((type) => ({ a, b, type }))),
  );
  const before = structuredClone({ ids, edges, groups });
  const result = project(ids, edges, groups);
  const raw = [...result.edges.flatMap((e) => e.raw), ...result.internal.map((e) => e.raw)];
  assert.deepEqual(
    raw.sort((a, b) => a - b),
    edges.map((_, i) => i),
  );
  assert.deepEqual({ ids, edges, groups }, before);
  for (const e of result.edges) assert.ok(e.raw.every((i) => edges[i].type === e.type));
});

test('source steps without a reconstruction log only order the current slice', () => {
  const p = parseProject(files(doc('a', { step: 4 }), doc('z', { step: 2 })));
  assert.deepEqual(p.main.order, ['z', 'a']);
  assert.deepEqual(p.steps, [{ focus: 'z', label: 'Cafe' }]);
  assert.equal(p.by.get('a').step, 4);
});
