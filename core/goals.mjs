import { check, fields, id, text, unique } from './fields.mjs';

const states = ['active', 'pause', 'done', 'me', 'them'];
export const goalPath = (key) => 'goal-' + key;
export const outsidePath = 'goals-outside';
export const marksPath = 'goals-marks';
export const markKinds = ['turn', 'decision', 'stuck'];

// The owner words the goals. Checks only say which articles serve each one,
// so membership never enters the layout, dependency graph or folding groups.
export function projectGoals(goals, resolve, paths = [], clean) {
  const words = (value, limit) => {
    check(text(value) && value.length <= limit && !/[\u0000-\u001f\u007f]/.test(value), 'Invalid goal text');
    clean?.(value);
    return value;
  };
  const members = (list) => {
    check(Array.isArray(list) && list.length <= 1000, 'Expected at most 1000 goal members');
    const ids = list.map(resolve);
    check(ids.every(id) && unique(ids), 'Unknown or duplicate goal member');
    return ids;
  };
  const page = (key) => {
    const found = resolve(key);
    check(id(found), 'Unknown goal page');
    return found;
  };
  const date = (day) => {
    const valid = /^\d{4}-\d\d-\d\d$/.test(day) && new Date(day + 'T00:00:00Z');
    check(valid && !Number.isNaN(+valid) && valid.toISOString().startsWith(day), 'Invalid day of a goal check or mark');
    return day;
  };
  fields(goals, ['page', 'title', 'current', 'outside', 'marks', 'check']);
  check(Array.isArray(goals.current) && goals.current.length <= 5, 'Expected at most 5 current goals');
  const current = goals.current.map((goal) => {
    fields(goal, ['id', 'label', 'title', 'done', 'state', 'now', 'members']);
    check(id(goal.id) && goal.id.length <= 64 && states.includes(goal.state), 'Invalid goal');
    return {
      id: goal.id, label: words(goal.label, 24), title: words(goal.title, 200), done: words(goal.done, 200),
      state: goal.state, ...(goal.now !== undefined && { now: words(goal.now, 200) }), members: members(goal.members),
    };
  });
  check(unique(current.map((goal) => goal.id)), 'Duplicate goal');
  const outside = members(goals.outside);
  check(!current.some((goal) => goal.members.some((key) => outside.includes(key))), 'An article cannot serve a goal and none');
  const taken = new Set([outsidePath, marksPath, ...current.map((goal) => goalPath(goal.id))]);
  check(!paths.some((path) => taken.has(path.id)), 'A reading path uses the ID of a goal');
  const result = { page: page(goals.page), title: words(goals.title, 200), current, outside };
  if (goals.marks !== undefined) {
    check(Array.isArray(goals.marks) && goals.marks.length > 0 && goals.marks.length <= 200, 'Expected 1 to 200 marks');
    result.marks = goals.marks.map((mark) => {
      fields(mark, ['page', 'kind', 'text', 'day']);
      check(markKinds.includes(mark.kind), 'Unknown kind of mark');
      return { page: page(mark.page), kind: mark.kind, text: words(mark.text, 60), day: date(mark.day) };
    });
    check(unique(result.marks.map((mark) => mark.page)), 'An article carries one mark');
  }
  if (goals.check !== undefined) {
    const { page: report, day, since } = goals.check;
    fields(goals.check, ['page', 'day', 'since']);
    check(Number.isSafeInteger(since) && since >= 0, 'Invalid count since a goal check');
    result.check = { page: page(report), day: date(day), since };
  }
  return result;
}

// The highlight, step buttons and links treat a goal as one more reading path.
export function goalPaths(goals) {
  if (!goals) return [];
  const all = goals.current.map((goal) => ({ id: goalPath(goal.id), title: goal.title, members: goal.members }));
  all.push({ id: outsidePath, title: 'Outside current goals', members: goals.outside });
  all.push({ id: marksPath, title: 'Turning points', members: (goals.marks ?? []).map((mark) => mark.page) });
  return all.filter((path) => path.members.length);
}

// A cover speaks for its folded articles. It shows the latest mark and counts the rest.
export function cardMark(marks, ids) {
  const own = marks?.filter((mark) => ids.includes(mark.page)) ?? [];
  return own.length ? { ...own.at(-1), more: own.length - 1 } : undefined;
}
