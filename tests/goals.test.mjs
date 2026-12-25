import assert from 'node:assert/strict';
import test from 'node:test';
import { cardMark, goalPaths, projectGoals } from '../core/goals.mjs';
import { pack, parseProject } from '../core/documents.mjs';

const goal = (id, members, extra = {}) =>
  ({ id, label: 'Faster print', title: 'A part prints in an hour', done: 'Ten parts in a row', state: 'active', members, ...extra });
const goals = (extra = {}) => ({
  page: 'home', title: 'Anyone can print a spare part',
  current: [goal('speed', ['b', 'a'], { now: 'Two parts printed', state: 'me' }), goal('price', [])],
  outside: ['c'], check: { page: 'check', day: '2026-02-28', since: 2 }, ...extra,
});
const mark = (page, extra = {}) => ({ page, kind: 'turn', text: 'Drew a poster', day: '2026-02-27', ...extra });
const known = new Set(['home', 'a', 'b', 'c', 'check']);
const read = (value, paths) => projectGoals(value, (k) => known.has(k) ? k : undefined, paths);

test('goals keep the recorded order and become paths only when they have articles', () => {
  const result = read(goals());
  assert.deepEqual(result, goals());
  assert.deepEqual(goalPaths(result).map((p) => [p.id, p.members]), [['goal-speed', ['b', 'a']], ['goals-outside', ['c']]]);
  assert.deepEqual(goalPaths(undefined), []);
});

test('marks keep their order, become one path and speak for folded articles', () => {
  const marks = [mark('b', { kind: 'decision' }), mark('a', { kind: 'stuck', text: 'Nozzle clogged' })];
  const result = read(goals({ marks }));
  assert.deepEqual(result.marks, marks);
  assert.deepEqual(goalPaths(result).at(-1), { id: 'goals-marks', title: 'Turning points', members: ['b', 'a'] });
  assert.deepEqual(cardMark(marks, ['c', 'a', 'b']), { ...marks[1], more: 1 });
  assert.deepEqual(cardMark(marks, ['b']), { ...marks[0], more: 0 });
  assert.equal(cardMark(marks, ['c']), undefined);
  assert.equal(cardMark(undefined, ['a']), undefined);
  assert.throws(() => read(goals({ marks }), [{ id: 'goals-marks' }]), /ID of a goal/);
});

test('an owner can close the last current goal', () => {
  assert.deepEqual(read(goals({ current: [] })).current, []);
});

test('goals reject unknown articles, contradictions and invented dates', () => {
  const wrong = [
    goals({ page: 'gone' }), goals({ title: ' ' }), goals({ extra: 1 }), goals({ marks: [] }),
    goals({ marks: [mark('a'), mark('a')] }), goals({ marks: [mark('gone')] }), goals({ marks: [mark('a', { kind: 'win' })] }),
    goals({ marks: [mark('a', { day: '2026-02-30' })] }), goals({ marks: [mark('a', { text: 'x'.repeat(61) })] }),
    goals({ current: Array.from({ length: 6 }, (_, i) => goal('g' + i, [])) }),
    goals({ current: [goal('speed', []), goal('speed', [])] }),
    goals({ current: [goal('speed', ['a', 'a'])] }), goals({ current: [goal('speed', ['gone'])] }),
    goals({ current: [goal('speed', ['c'])] }), goals({ current: [goal('speed', [], { state: 'soon' })] }),
    goals({ current: [goal('speed', [], { label: 'A label that is far too long' })] }),
    goals({ check: { page: 'check', day: '2026-02-30', since: 0 } }),
    goals({ check: { page: 'check', day: '2026-02-28', since: -1 } }),
  ];
  for (const value of wrong) assert.throws(() => read(value));
  assert.throws(() => read(goals(), [{ id: 'goal-speed' }]), /ID of a goal/);
});

test('only the main view of a project can carry goals', () => {
  const page = (id) => pack({ id, role: 'report', by: 'Shop' }, '# ' + id + '\n\nText.');
  const files = (view, name = 'main') => new Map([
    ['project.md', pack({ schema: 'meatmap/1', id: 'shop' }, '# Shop')],
    ...[...known].map((id) => ['docs/' + id + '.md', page(id)]),
    ['views/' + name + '.md', pack({ id: name, ...view }, '# Contents')],
  ]);
  assert.deepEqual(parseProject(files({ goals: goals() })).main.goals, goals());
  assert.throws(() => parseProject(files({ goals: goals() }, 'other')), /views\/main\.md/);
});
