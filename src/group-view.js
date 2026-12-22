import { cardSize } from '../core/card-data.mjs';
import { layoutView } from '../core/overview.mjs';

// Route the entry and exit through the same layout as the cards. These two
// points belong to the controls. They never become selectable documents,
// graph relationships, sources or history entries.
export function groupView(view, graph, reserved) {
  function unique(base) {
    let name = base;
    for (let i = 1; reserved.has(name); i++) name = base + '-' + i;
    return name;
  }
  const input = unique('mm-entry'), output = unique('mm-exit');
  const roots = new Set(view.ids), ends = new Set(view.ids);
  for (const edge of view.es) {
    if (edge.undirected) continue;
    roots.delete(edge.b);
    ends.delete(edge.a);
  }
  const spokes = [
    ...[...roots].map((b) => ({ a: input, b, type: 'refs' })),
    ...[...ends].map((a) => ({ a, b: output, type: 'refs' })),
  ];
  const groups = [...view.groups].map(([id, members]) => ({ id, members }));
  const order = [input, ...view.ids, ...groups.flatMap((g) => g.members), output];
  const routed = layoutView({ id: view.id, order, groups }, [...graph, ...spokes], cardSize);
  const points = new Map(routed.ns.map((n) => [n.id, n]));
  const lines = [], es = [];
  for (const edge of routed.es) {
    if (edge.a === input || edge.b === output) lines.push(edge);
    else es.push(edge);
  }
  // Old snapshots can use a different classification for a context edge.
  // Never publish a partial set of boundary paths or change that edge's role.
  const key = (e) => [e.a, e.b, e.undirected ? 1 : 0, ...e.raw].join(':');
  const original = new Set(view.es.map(key));
  if (lines.length !== spokes.length || es.length !== original.size || es.some((e) => !original.has(key(e))))
    return view;
  return {
    ...view,
    ns: view.ns.map((n) => ({ ...n, ...points.get(n.id) })),
    es,
    boundary: { input: points.get(input), output: points.get(output), lines },
  };
}

export function projectBoundary(boundary, axes, width, height, nodes) {
  if (!boundary) return null;
  const { input, output, lines } = boundary;
  const locations = new Map(nodes.map((n) => [n.id, n.position]));
  function port(node, sign) {
    const [x, y] = axes.point(node.x, node.y);
    return [x + (axes.vertical ? 0 : sign * width / 2), y + (axes.vertical ? sign * height / 2 : 0)];
  }
  const start = port(input, 1), end = port(output, -1);
  const routes = lines.map(({ a, b, via = [] }) => {
    const entering = a === input.id;
    const id = entering ? b : a;
    const { x, y } = locations.get(id);
    const offset = entering ? 0 : 1;
    const card = [x + width * (axes.vertical ? .5 : offset), y + height * (axes.vertical ? offset : .5)];
    return {
      id, entering, start: entering ? start : card, end: entering ? card : end,
      via: via.map(([u, v]) => axes.point(u, v)),
    };
  });
  return { start, end, routes };
}

// A list command explicitly frames a level. Reopening its cover on the graph
// resumes the deepest saved place within that branch. A step or snapshot
// change gets its own map of positions.
export function rememberLevel(places, path, nextPath, position) {
  const scope = path.at(-1) || '';
  places.set(scope, { ...places.get(scope), here: position });
  for (let i = 0; i < path.length; i++) {
    if (path[i] === nextPath[i]) continue;
    const key = path[i];
    places.set(key, { ...places.get(key), resume: position });
  }
}

export function savedViewport(place, { width, height, vertical }) {
  if (place?.width === width && place.height === height && place.vertical === vertical)
    return place.camera;
  return null;
}
