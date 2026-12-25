// Optional curated views over a single graph, independent of the source notes.
// One grid cell leaves space on all sides for incoming routes and review labels.
import { compile, boundsFor } from './model.mjs';
import { flowsRight, wholeProject } from './flow.mjs';
const fits = ([x, y]) =>
  Number.isSafeInteger(x) && Number.isSafeInteger(y) && Math.abs(x) <= 10000 && Math.abs(y) <= 10000;
const xy = ([x, y]) => [x * 0.98, y * 1.16];
function layout(frame, topics, small) {
  const points = new Map(),
    slots = new Set(),
    links = new Map();
  const available = new Set(frame.nodes.map((n) => n.id));
  const groups = [];
  for (const { id, tab, title = tab, icon = 'goal', grid, origin = [0, 0], narrow, walk = [] } of topics) {
    if (
      typeof id !== 'string' ||
      !/^[a-z0-9][a-z0-9_-]*$/i.test(id) ||
      id === 'all' ||
      typeof tab !== 'string' ||
      !tab ||
      typeof title !== 'string' ||
      typeof icon !== 'string' ||
      !Array.isArray(grid) ||
      !Array.isArray(walk)
    )
      throw Error('invalid topic ' + id);
    const base = small && narrow ? narrow : origin;
    if (!Array.isArray(base) || !fits(base)) throw Error('invalid origin ' + id);
    const area = [];
    for (const [node, x, y, sx = x, sy = y] of grid) {
      if (!available.has(node)) continue;
      const here = [base[0] + (small ? sx : x), base[1] + (small ? sy : y)];
      if (!fits(here) || slots.has(here.join()) || points.has(node))
        throw Error('invalid or duplicate slot for ' + node);
      slots.add(here.join());
      points.set(node, { cell: here, group: id });
      const [wx, wy] = xy(here);
      area.push({ id: node, x: wx, y: wy });
    }
    if (!area.length) continue;
    const focus = boundsFor(area);
    const [l, t, r, b] = focus;
    const steps = walk.filter((key) => area.some((a) => a.id === key));
    groups.push({
      id,
      title,
      icon,
      tab,
      root: area[0].id,
      at: [(l + r) / 2, (t + b) / 2],
      focus,
      hint: area.length + ' · ' + tab,
      steps,
    });
  }
  for (const id of available) if (!points.has(id)) throw Error('missing topic for ' + id);
  if (new Set(groups.map((g) => g.id)).size !== groups.length) throw Error('duplicate topic');
  if (!small) {
    for (const e of frame.edges) links.set(e, route(points.get(e.from).cell, points.get(e.to).cell, slots));
  }
  return { points, groups, links };
}

// When the authored order is valid, preserve the coordinates. Route skipped
// columns in a clear horizontal lane between rows. The only changes of height
// occur between cards, and both endpoints still face right.
function route([x, y], [a, b], slots) {
  const edge = { ports: 'rl' };
  if (a <= x + 1) return edge;
  if (y === b) {
    let clear = true;
    for (let i = x + 1; i < a && clear; i++) clear = !slots.has([i, y].join());
    if (clear) return edge;
  }
  const lane = y + (b < y ? -0.5 : 0.5);
  edge.via = [
    [x + 0.44, y],
    [x + 0.56, lane],
    [a - 0.56, lane],
    [a - 0.44, b],
  ].map(xy);
  return edge;
}

export function withTopics(frame, topics) {
  if (!Array.isArray(topics) || !topics.length) throw Error('expected an array of topics');
  const wide = layout(frame, topics, false);
  // Still validate legacy mobile coordinates, but never rearrange a branch
  // when the viewport changes size.
  layout(frame, topics, true);
  const groups = wide.groups.map(({ steps, ...g }) => ({
    ...g,
    smallFocus: g.focus,
    smallAt: g.at,
  }));
  const nodes = frame.nodes.map((n) => {
    const cell = wide.points.get(n.id);
    const [x, y] = xy(cell.cell);
    return { ...n, group: cell.group, x, y, compact: [x, y] };
  });
  const edges = frame.edges.map((e) => {
    // A previous layout can have bends even if the new link is straight.
    const { via, ports, smallRoute, end, undirected, ...link } = e;
    return { ...link, ...wide.links.get(e) };
  });
  const paths = Object.fromEntries(
    wide.groups.filter((g) => g.steps.length > 1).map((g) => [g.id, { title: 'Step by step', steps: g.steps }]),
  );
  const out = { ...frame, nodes, edges, groups, paths, topicLayout: true, flow: 'lr' };
  if (!flowsRight(out)) return wholeProject(out);
  compile(out);
  return out;
}
