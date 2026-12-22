import { check, fields, id, text, unique } from './fields.mjs';

// Both authored paths and questions use the same public labels.
export function pathLabels(paths, memberField, clean) {
  check(Array.isArray(paths) && paths.length <= 32, 'Expected at most 32 reading paths');
  const seen = new Set();
  function label(value, limit) {
    check(text(value) && value.length <= limit && !/[\u0000-\u001f\u007f]/.test(value), 'Invalid reading path text');
    clean?.(value);
  }
  return Array.from(paths, (path) => {
    fields(path, ['id', 'title', 'tag', 'desc', memberField]);
    check(id(path.id) && !seen.has(path.id), 'Invalid or duplicate reading path ID');
    seen.add(path.id);
    clean?.(path.id);
    label(path.title, 200);
    label(path.tag, 32);
    if (path.desc !== undefined) label(path.desc, 512);
    return path;
  });
}

// Paths index existing articles in editorial order. Membership is local to
// each path and never enters the layout, dependency graph or folding groups.
export function readingPaths(paths, resolveMember, clean) {
  return pathLabels(paths, 'members', clean).map(path => {
    check(
      Array.isArray(path.members) && path.members.length >= 2 && path.members.length <= 1000,
      'Expected 2 to 1000 reading path members',
    );
    const members = Array.from(path.members, resolveMember);
    check(members.every(id) && unique(members), 'Unknown or duplicate reading path member');
    return { ...path, members };
  });
}
