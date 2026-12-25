import { boundsFor, compile, DX, W } from './model.mjs';
import { projectLayout } from '../shared/core/overview.mjs';
import { routeAdvances } from '../shared/core/direction.mjs';

const key = (e) => JSON.stringify([e.from, e.to, e.type]);

// Existing authored maps may supply their own positions. Check the visible
// ports and bends, since an increasing center-to-center x is not sufficient.
export function flowsRight(frame) {
  const x = new Map(frame.nodes.map((n) => [n.id, n.x]));
  return frame.edges.every((edge) => {
    if ((edge.ports || 'rl') !== 'rl' || (edge.end && edge.end !== 'l')) return false;
    if (edge.undirected && edge.type === 'uses') return false;
    const from = edge.undirected ? edge.to : edge.from;
    const to = edge.undirected ? edge.from : edge.to;
    return routeAdvances(x.get(from), x.get(to), edge.via, { width: W, step: DX });
  });
}

export function wholeProject(frame, layout = projectLayout(frame)) {
  const { points, routes } = layout;
  const nodes = frame.nodes.map((n) => {
    const { x, y } = points.get(n.id);
    return { ...n, x, y, compact: [x, y] };
  });
  const edges = frame.edges.map(({ ports, end, via, smallRoute, undirected, ...e }) => {
    const route = routes.get(key(e));
    if (!route) throw Error('missing route for ' + key(e));
    return { ...e, ...route };
  });
  const groups = frame.groups.map((g) => {
    const members = nodes.filter((n) => n.group === g.id);
    const focus = boundsFor(members);
    const root = members.find((n) => n.x === focus[0] && n.root) || members.find((n) => n.x === focus[0]);
    const at = [root.x, root.y];
    return { ...g, root: root.id, focus, smallFocus: focus, at, smallAt: at };
  });
  const out = { ...frame, flow: 'lr', topicLayout: true, nodes, edges, groups };
  if (!flowsRight(out)) throw Error('Invalid left-to-right layout');
  compile(out);
  return out;
}

// Adjacent revisions can share geometry only when all their directed links
// are still present. A reparented or reversed link requires a fresh layout.
// A later cycle must not remove the arrowhead from a previously directed link.
export function flowFrames(frames) {
  const last = frames.at(-1);
  const layout = projectLayout(last);
  return frames.map((f) => {
    const compatible =
      f.nodes.length >= last.nodes.length * 0.75 &&
      f.nodes.every((n) => layout.points.has(n.id)) &&
      f.edges.every((e) => {
        const route = layout.routes.get(key(e));
        return route && (!route.undirected || f.edges.length === last.edges.length);
      });
    return wholeProject(f, compatible ? layout : undefined);
  });
}
