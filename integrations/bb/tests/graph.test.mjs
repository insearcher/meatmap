import test from 'node:test';
import assert from 'node:assert/strict';
import { readNote, confirmed, inspect, inboxKeys } from '../skills/meatmap/scripts/core/graph.mjs';
const md = (header, body = 'A') => '---\n' + header + '\n---\n# ' + body + '\n';
const base = '# A\nThe venue closes at 19:00.\n';
const build = (a = base, b = 'Schedule', c = 'Outcome') => {
  const second = md('uses: a@' + readNote('a.md', a).revision, b);
  return new Map([
    ['a.md', a],
    ['b.md', second],
    [
      'c.md',
      md('uses: b@' + readNote('b.md', second).revision + '\nkind: decision\nsource: chat-1\nstate: done', c),
    ],
  ]);
};
const get = (g, id) => g.nodes.find((n) => n.id === id);
const apply = (files, id, ticket, evidence) => {
  const { file, text } = confirmed(files, id, ticket, evidence);
  files.set(file, text);
  return inspect(files);
};
test('plain Markdown, explicit stable id, quoted fields and CRLF', () => {
  const plain = readNote('Task-1.md', '# Description\n\n- item');
  assert.equal(plain.id, 'Task-1');
  assert.equal(plain.note, '- item');
  const v = md('id: account\nby: "agent: north"\nstate: pause\nreason: waiting for a reply');
  assert.equal(
    readNote('n.md', v).revision,
    readNote('other.md', '\ufeff' + v.replaceAll('\n', '\r\n')).revision,
  );
  assert.equal(readNote('n.md', v).by, 'agent: north');
});
test('rejects malformed, duplicate and ambiguous input', () => {
  for (const bad of [
    'no title',
    '---\n# No end',
    md('state: misspelt'),
    md('state: me\nstate: active'),
    md('id: ../path'),
    md('uses: x@abc'),
    md('uses: c, c'),
    md('by: "x\\ny"'),
    md('by: "invalid'),
    md('kind: money'),
    md('state: '),
    md('needs: value\n  more'),
    md('refs: .bad'),
    md('uses: b\nrefs: b'),
    md('uses: a'),
    md('source: ok,'),
    '# A\n<<<<<<< branch\n',
    md('bad: 1'),
  ])
    assert.throws(() => readNote('a.md', bad));
  assert.throws(
    () =>
      inspect(
        new Map([
          ['a.md', md('id: d')],
          ['b.md', md('id: d')],
        ]),
      ),
    /duplicate id/,
  );
  assert.throws(() => inspect(new Map()), /no Markdown/);
});
test('only direct impacts queue initially, and rejection of a stale review', () => {
  const files = build();
  assert.equal(inspect(files).pending, false);
  files.set('a.md', base + 'change');
  const now = inspect(files);
  assert.deepEqual(
    now.queue.map((q) => q.id),
    ['b'],
  );
  assert.deepEqual(now.blocked, ['c']);
  assert.deepEqual(now.waiting, []);
  assert.throws(() => confirmed(files, 'c', 'any', 'answer'), /blocked/);
  files.set('a.md', base + 'change 2');
  assert.throws(() => confirmed(files, 'b', now.queue[0].ticket), /stale/);
  const latest = inspect(files);
  files.set('b.md', files.get('b.md') + 'revised');
  assert.throws(() => confirmed(files, 'b', latest.queue[0].ticket), /stale/);
});
test('reaffirmed unchanged claim stops propagation', () => {
  const files = build();
  const initial = inspect(files);
  files.set('a.md', base + '  \nexplanation');
  const after = apply(files, 'b', inspect(files).queue[0].ticket, 'agent-check');
  assert.equal(get(initial, 'b').revision, get(after, 'b').revision);
  assert.equal(get(initial, 'c').content, get(after, 'c').content);
  assert.equal(get(after, 'c').freshness, 'current');
  assert.deepEqual(after.queue, []);
  assert.ok(!after.pending);
});
test('changed result preserves old accepted state and requires new human evidence', () => {
  const files = build();
  const old = files.get('c.md');
  files.set('a.md', base + 'new fact');
  files.set('b.md', files.get('b.md') + 'new plan');
  const after = apply(files, 'b', get(inspect(files), 'b').ticket);
  assert.equal(files.get('c.md'), old);
  assert.equal(get(after, 'c').state, 'done');
  assert.equal(get(after, 'c').reviewer, 'person');
  assert.deepEqual(after.waiting, ['c']);
  const token = get(after, 'c').ticket;
  for (const bad of [undefined, 'chat-1', 'a b', 'a,b', 'foo\nbar'])
    assert.throws(() => confirmed(files, 'c', token, bad));
  const reviewed = apply(files, 'c', token, 'chat-2');
  assert.equal(get(reviewed, 'c').checked, 'chat-2');
  assert.equal(get(reviewed, 'c').freshness, 'current');
  assert.throws(() => confirmed(files, 'c', token, 'chat-3'), /current/);
});
test('new edge stays unreviewed without a pin; preserves CRLF and body', () => {
  const files = new Map([
    ['a.md', base],
    ['b.md', md('uses: a\nstate: active', 'B').replaceAll('\n', '\r\n') + 'uses: a\r\n'],
  ]);
  const state = inspect(files);
  assert.equal(state.queue[0].changes[0].condition, 'new');
  const updated = confirmed(files, 'b', state.queue[0].ticket);
  assert.ok(updated.text.endsWith('# B\r\nuses: a\r\n'));
  assert.doesNotMatch(updated.text, /(?<!\r)\n/);
});
test('multiple prerequisites hold a join until all branches are checked', () => {
  const files = new Map([
    ['x.md', base],
    ['y.md', md('uses: x')],
    ['z.md', md('uses: x')],
    ['q.md', md('uses: y, z')],
  ]);
  const now = inspect(files);
  assert.deepEqual(
    now.queue.map((q) => q.id),
    ['y', 'z'],
  );
  assert.deepEqual(now.blocked, ['q']);
  let next = apply(files, 'z', get(now, 'z').ticket);
  assert.deepEqual(get(next, 'q').blockedBy, ['y']);
  next = apply(files, 'y', get(now, 'y').ticket);
  assert.deepEqual(
    next.queue.map((q) => q.id),
    ['q'],
  );
  assert.equal(next.queue[0].changes.length, 2);
});
test('strong cycles fail, context cycles and dangling references stay distinct', () => {
  const files = new Map([
    ['a.md', md('uses: b')],
    ['b.md', md('uses: a')],
  ]);
  assert.throws(() => inspect(files), /a -> b -> a/);
  const g = inspect(
    new Map([
      ['a.md', md('refs: b, missing')],
      ['b.md', md('refs: a')],
    ]),
  );
  assert.equal(g.queue.length, 0);
  assert.equal(g.edges.length, 2);
  assert.deepEqual(g.missingRefs, [{ node: 'a', target: 'missing' }]);
  assert.equal(g.pending, true);
});
test('missing files and restoration', () => {
  const files = build();
  files.delete('a.md');
  const g = inspect(files);
  assert.deepEqual(g.missing, ['b']);
  assert.deepEqual(g.blocked, ['c']);
  assert.throws(() => confirmed(files, 'b', 'bad'), /missing/);
  files.set('a.md', base);
  assert.equal(inspect(files).pending, false);
});
test('inbox flagging covers multiple instructions from a single message', () => {
  const files = new Map([
    ['a.md', md('state: done\nsource: m1\nanswer: m2')],
    ['b.md', md('state: done\nsource: m1')],
  ]);
  const inbox = inboxKeys(
    '// comment\n\nm1 a Comparison\nm1 b Choice\nm1 c Handoff\nm4 a Another task\nm3\nm3\n',
  );
  assert.ok(!inspect(files, ['m1']).pending);
  const g = inspect(files, inbox);
  assert.deepEqual(
    g.gaps.map((x) => x.issue),
    ['no-answer', 'unassigned', 'wrong-source', 'unlinked'],
  );
  assert.deepEqual(g.unlinked, ['m4', 'm3']);
  assert.equal(g.prompts.length, 5);
  assert.throws(() => inspect(files, ['m1 bad&token']), /inbox.txt/);
});
test('cancellation is separate from task activity and must cite evidence when audited', () => {
  const f = new Map([['q.md', md('state: me\nkind: question\nsource: r1\nask: Next step?')]]);
  const check = () => inspect(f, ['r1 q Assignment']);
  assert.deepEqual(check().waiting, ['q']);
  f.set('q.md', md('state: cancel\nsource: r1\nanswer: r1'));
  assert.equal(check().gaps[0].issue, 'no-answer');
  f.set('q.md', md('state: cancel\nsource: r1\nanswer: r2'));
  assert.deepEqual(check().waiting, []);
  assert.equal(check().pending, false);
});
test('reordering inputs and editing light references does not invalidate consumers', () => {
  const f = build();
  f.set('b.md', f.get('b.md').replace('---\nuses:', '---\nrefs: c\nuses:'));
  assert.ok(!inspect(f).pending);
  const one = readNote('v.md', md('uses: a, b\nsource: c,d'));
  const two = readNote('v.md', md('uses: b, a\nsource: d,c'));
  assert.equal(one.revision, two.revision);
});

test('unverified premises postpone a request until its author checks them', () => {
  const f = new Map([
    ['input.md', '# A'],
    ['q.md', md('uses: input\nstate: me\nneeds: Alex')],
  ]);
  const g = inspect(f);
  assert.deepEqual(g.waiting, []);
  const after = apply(f, 'q', g.queue[0].ticket);
  assert.deepEqual(after.waiting, ['q']);
});
test('a prior decision answer is not fresh evidence', () => {
  const f = new Map([
    ['input.md', '# A'],
    ['q.md', md('uses: input\nkind: decision\nstate: done\nsource: q1\nanswer: r1')],
  ]);
  const g = inspect(f, ['r1']);
  assert.deepEqual(g.gaps, []);
  assert.throws(() => confirmed(f, 'q', g.queue[0].ticket, 'r1'), /new owner/);
});
