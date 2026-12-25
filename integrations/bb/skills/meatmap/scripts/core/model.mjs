import { W, H, DX, DY, ZMIN, ZMAX, norm } from '../shared/core/model.mjs';

export { W, H, DX, DY, ZMIN, ZMAX, norm };
export const modes = {
  review: {
    title: 'Review',
    tag: 'Needs review',
    icon: 'question',
    desc: 'Review these nodes first. Downstream work is waiting for them.',
  },
  me: {
    title: 'Needs you',
    tag: 'Needs you',
    icon: 'me',
    desc: 'Your action or reply is needed to continue.',
  },
  them: {
    title: 'Waiting on others',
    tag: 'Waiting on others',
    icon: 'them',
    desc: 'The next step depends on someone else.',
  },
  pause: { title: 'Paused', tag: 'Paused', icon: 'pause', desc: 'What is on hold and when to resume.' },
  active: { title: 'In progress', tag: 'In progress', icon: 'active', desc: 'Open topics and assignments.' },
  done: {
    title: 'Done',
    tag: 'Done',
    icon: 'done',
    desc: 'Decisions and results with their authors.',
  },
  cancel: {
    title: 'Cancelled',
    tag: 'Cancelled',
    icon: 'cancel',
    desc: 'Cancelled, deferred or archived tasks.',
  },
  idea: { title: 'Ideas', tag: 'Idea', icon: 'idea', desc: 'Proposals awaiting a decision.' },
};
export const kinds = {
  goal: 'Goal',
  task: 'Task',
  question: 'Question',
  decision: 'Decision',
  result: 'Result',
  idea: 'Idea',
};
export const labelOf = (n) => n.label || modes[n.state].tag;
export const location = (n) => ({ x: n.x * DX, y: n.y * DY });
export const viewportFor = (box, width, height, max = 1.13, padding = 28, min = ZMIN) => {
  const [l, t, r, b] = box;
  const x = ((l + r) * DX) / 2,
    y = ((t + b) * DY) / 2;
  const zoom = Math.max(
    min,
    Math.min(max, (width - 2 * padding) / ((r - l) * DX + W), (height - 2 * padding) / ((b - t) * DY + H)),
  );
  return { x: width / 2 - x * zoom, y: height / 2 - y * zoom, zoom };
};
// Reserve the bottom strip for the zoom controls. A tall graph may need a
// smaller zoom than the normal navigation floor, especially in the BB panel.
export function projectViewport(bounds, width, height) {
  const narrow = width < 648;
  return viewportFor(bounds, width, height - (narrow ? 56 : 70), 1.16, narrow ? 16 : 26, 0.00001);
}
export const initialRoute = (model) =>
  model.format === 'notes' && model.groups.length > 1 ? 'all' : model.groups[0].id;
export const boundsFor = (nodes) => [
  Math.min(...nodes.map((n) => n.x)),
  Math.min(...nodes.map((n) => n.y)),
  Math.max(...nodes.map((n) => n.x)),
  Math.max(...nodes.map((n) => n.y)),
];
export const requestFor = (n) => n.needs || 'You';
export function matches(n, k, person) {
  if (k === 'review') return n.freshness === 'review' || n.freshness === 'missing';
  if (k === 'me')
    return (
      ((n.state === 'me' && (!n.freshness || n.freshness === 'current')) || n.reviewer === 'person') &&
      (!person || person === requestFor(n))
    );
  return n.state === k;
}
// Only a single overarching goal is excluded from work in progress.
// Multiple goals are independent directions. Legacy v1 maps keep all nodes.
export function workItems({ nodes, format }) {
  const goals = format === 'notes' ? nodes.filter((n) => n.kind === 'goal') : [];
  const goal = goals.length === 1 ? goals[0] : null;
  const steps = goal ? nodes.filter((n) => n !== goal) : nodes;
  return { goal, steps, active: steps.filter((n) => matches(n, 'active')) };
}
export function openStepsBrief({ active, waiting, paused, results }) {
  const counts = [
    active.length && 'In progress · ' + active.length,
    waiting.length && 'Awaiting reply · ' + waiting.length,
    paused.length && 'Paused · ' + paused.length,
    results.length && 'Completed reports · ' + results.length,
  ];
  return {
    title: 'Open steps',
    summary: counts.filter(Boolean).join(' / '),
    ...(active.length > 1 && { filter: 'active', action: 'Open “In progress”' }),
  };
}
const sha = (s) => typeof s === 'string' && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(s);
const fileCount = (n) => Number.isSafeInteger(n) && n >= 0;

function checkedTime(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|\+00:00)$/.test(value))
    return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 19) !== value.slice(0, 19))
    return null;
  return value;
}

// A snapshot can come from outside the generator. Never treat a broken
// reference as an unlinked commit or display raw Git output as a diagnostic.
function readRepository(raw, ids) {
  if (
    typeof raw?.name !== 'string' ||
    !/^[\p{L}\p{N}][\p{L}\p{N}_.-]{0,63}$/u.test(raw.name) ||
    !sha(raw.base) ||
    !Array.isArray(raw.commits)
  )
    return null;
  const head = sha(raw.head) ? raw.head : null;
  const { staged, unstaged, untracked } = raw.worktree || {};
  const worktree = [staged, unstaged, untracked].every(fileCount) ? { staged, unstaged, untracked } : null;
  const reason =
    typeof raw.reason === 'string' &&
    /[a-z]/i.test(raw.reason) &&
    /^[a-z0-9 ,.:()“”…–—-]{1,200}$/i.test(raw.reason)
      ? raw.reason
      : null;
  const seen = new Set(),
    commits = [];
  let complete =
    raw.complete === true && !!head && head.length === raw.base.length && raw.reason === null &&
    raw.commits.length <= 200 && (raw.commits.length ? raw.commits[0]?.sha === head : head === raw.base);
  for (const c of raw.commits.slice(0, 200)) {
    if (
      !sha(c?.sha) ||
      c.sha.length !== raw.base.length || c.sha === raw.base || seen.has(c.sha) ||
      !Array.isArray(c.nodes) ||
      c.nodes.length > ids.size ||
      !c.nodes.every((id) => typeof id === 'string' && ids.has(id)) ||
      new Set(c.nodes).size !== c.nodes.length
    ) {
      complete = false;
      continue;
    }
    seen.add(c.sha);
    commits.push({ sha: c.sha, nodes: c.nodes });
  }
  return { name: raw.name, base: raw.base, head, complete, reason, worktree, commits };
}

function readGit(raw, ids) {
  const checkedAt = checkedTime(raw.checkedAt);
  const rows = Array.isArray(raw.repositories) ? raw.repositories : [];
  const repositories = [];
  const names = new Set();
  for (const row of rows.slice(0, 8)) {
    const repo = readRepository(row, ids);
    if (!repo || names.has(repo.name)) continue;
    names.add(repo.name);
    repositories.push(repo);
  }
  const missing = !rows.length || repositories.length !== rows.length;
  return { checkedAt, repositories, ...(missing && { missing }) };
}

export function compile(data) {
  if (data.version !== 1) throw Error('Unsupported data format');
  const { nodes, edges, groups, threads } = data;
  const lookup = new Map(nodes.map((n) => [n.id, n]));
  const byGroup = new Map(groups.map((g) => [g.id, g]));
  const { active } = workItems(data);
  const stateLists = Object.fromEntries(
    Object.keys(modes).map((k) => [
      k,
      (k === 'active' ? active : nodes.filter((n) => matches(n, k, data.person))).sort(
        (a, b) => (a.queue || 100) - (b.queue || 100),
      ),
    ]),
  );
  const adjacent = new Map(),
    term = new Map();
  // Keep the search index local to this frame. Attaching evidence never
  // changes a note's semantic revision or the versions pinned by its readers.
  const git = data.git == null ? null : readGit(data.git, lookup);
  const gitTerms = new Map();
  for (const repo of git?.repositories || []) {
    for (const commit of repo.commits) {
      for (const id of commit.nodes) {
        if (!gitTerms.has(id)) gitTerms.set(id, new Set());
        gitTerms.get(id).add(repo.name).add(commit.sha);
      }
    }
  }
  if (lookup.size !== nodes.length || byGroup.size !== groups.length) throw Error('Duplicate ID');
  for (const g of groups) {
    if (!lookup.has(g.root) || lookup.get(g.root).group !== g.id || !g.focus.every(Number.isFinite))
      throw Error('Check topic ' + g.title);
  }
  for (const n of nodes) {
    if (
      !byGroup.has(n.group) ||
      !Object.hasOwn(modes, n.state) ||
      n.state === 'review' ||
      !Object.hasOwn(kinds, n.kind) ||
      !n.title ||
      (!n.file && (!n.note || !n.sources?.length)) ||
      !Array.isArray(n.sources) ||
      ![n.x, n.y].every(Number.isFinite)
    )
      throw Error('Incomplete node ' + n.id);
    const sourceTerms = n.sources.flatMap((s) => {
      const t = threads[s.thread];
      if (!t || s.seq.some((num) => !Number.isInteger(num) || num <= 0))
        throw Error('Check source ' + n.id);
      return [t.host, t.title, t.id, ...s.seq.map((i) => '@thread:' + t.id + '#msg=' + i), ...s.seq];
    });
    term.set(
      n.id,
      norm(
        [
          n.title,
          n.tag,
          n.track,
          n.by,
          n.note,
          n.quote,
          n.file,
          n.needs,
          n.reason,
          n.checked,
          n.answer,
          n.id,
          ...(n.evidence || []),
          n.ask,
          byGroup.get(n.group).title,
          kinds[n.kind],
          labelOf(n),
          ...sourceTerms,
          ...(gitTerms.get(n.id) || []),
        ].join(' '),
      ),
    );
    adjacent.set(n.id, []);
  }
  for (const e of edges) {
    if (!lookup.has(e.from) || !lookup.has(e.to) || e.from === e.to || !e.action)
      throw Error('Check link ' + e.from + ' → ' + e.to);
    adjacent.get(e.from).push({ ...e, out: true, peer: lookup.get(e.to) });
    adjacent.get(e.to).push({ ...e, out: false, peer: lookup.get(e.from) });
  }
  for (const [key, path] of Object.entries(data.paths || {})) {
    if (!byGroup.has(key) || !path.steps.length || path.steps.some((id) => !lookup.has(id)))
      throw Error('Check history ' + key);
  }
  const all = boundsFor([...nodes, ...edges.flatMap((e) => (e.via || []).map(([x, y]) => ({ x, y })))]);
  return { ...data, ...(git && { git }), lookup, byGroup, adjacent, term, stateLists, all };
}

// Separate directed searches avoid pulling in the siblings of every upstream task.
// A reference provides context only. It cannot make another decision stale.
export function lineage(model, id) {
  const chosen = model.lookup.get(id);
  if (!chosen) return { before: [], after: [], all: [] };
  function walk(out) {
    const queue = [chosen],
      seen = new Set([id]);
    for (const node of queue) {
      for (const link of model.adjacent.get(node.id)) {
        if (link.type !== 'uses' || link.out !== out || seen.has(link.peer.id)) continue;
        queue.push(link.peer);
        seen.add(link.peer.id);
      }
    }
    return queue.slice(1).sort((a, b) => a.depth - b.depth);
  }
  const before = walk(false),
    after = walk(true);
  return { before, after, all: [...before, chosen, ...after] };
}
