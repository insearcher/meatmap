// Horizontal position is causal order, never a packing decision. Context
// references participate in this order unless they close a cycle. The latter
// retain their true endpoints and are rendered as unheaded dotted lines.
import { DX, W } from './model.mjs';
import { projectView } from './projection.mjs';
import { viewFlowsRight } from './direction.mjs';

const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const key = (e) => JSON.stringify([e.from, e.to, e.type]);
const round = (n) => Math.round(n * 10000) / 10000;

function rank(nodes, edges) {
  const ranks = new Map(nodes.map((n) => [n.id, 0]));
  const next = new Map(nodes.map((n) => [n.id, []]));
  const counts = new Map(ranks);
  const returns = new Set();
  const connect = (e) => {
    next.get(e.from).push(e.to);
    counts.set(e.to, counts.get(e.to) + 1);
  };
  // Strong dependencies already form a DAG. Context and untyped legacy
  // connections can close a loop, and must never reverse a dependency.
  // A section comes next, because a topic stays above an article that it
  // also relies on.
  for (const e of edges) if (e.type === 'uses') connect(e);
  const loose = edges.filter((e) => e.type !== 'uses');
  for (const e of [...loose.filter((e) => e.section), ...loose.filter((e) => !e.section)]) {
    const reachable = new Set([e.to]);
    for (const id of reachable) {
      if (id === e.from) break;
      for (const child of next.get(id)) reachable.add(child);
    }
    if (reachable.has(e.from)) returns.add(key(e));
    else connect(e);
  }
  const queue = nodes.map((n) => n.id).filter((id) => !counts.get(id));
  for (const id of queue) {
    for (const child of next.get(id)) {
      ranks.set(child, Math.max(ranks.get(child), ranks.get(id) + 1));
      counts.set(child, counts.get(child) - 1);
      if (!counts.get(child)) queue.push(child);
    }
  }
  if (queue.length !== nodes.length) throw Error('dependency cycle');
  return { ranks, returns };
}

// Weighted inversion count between adjacent columns. Connections sharing an
// endpoint do not cross. A context line is cheaper to cross than a dependency.
function crossings(layers) {
  let total = 0;
  for (let k = 1; k < layers.length; k++) {
    const tree = new Int32Array(layers[k].length + 1);
    let seen = 0;
    for (const u of layers[k - 1]) {
      for (const { v, w } of u.out) {
        let over = seen;
        for (let i = v.order + 1; i > 0; i -= i & -i) over -= tree[i];
        total += over * w;
      }
      for (const { v, w } of u.out) {
        seen += w;
        for (let i = v.order + 1; i < tree.length; i += i & -i) tree[i] += w;
      }
    }
  }
  return total;
}

function orderLayers(layers) {
  const reverse = [...layers].reverse();
  const index = (row) => row.forEach((v, i) => (v.order = i));
  layers.forEach(index);
  let best,
    low = Infinity;
  for (let pass = 0; pass < 12; pass++) {
    const direction = pass % 2 ? 'out' : 'in';
    for (const row of pass % 2 ? reverse : layers) {
      for (const u of row) {
        let value = 0,
          weight = 0;
        for (const { v, w } of u[direction]) {
          value += v.order * w;
          weight += w;
        }
        u.center = weight ? value / weight : u.order;
      }
      row.sort((a, b) => a.center - b.center || a.order - b.order);
      index(row);
    }
    const score = crossings(layers);
    if (score < low) {
      best = layers.map((row) => row.slice());
      low = score;
      if (!low) break;
    }
  }
  best.forEach(index);
  return best;
}

// Align consecutive links into horizontal runs. A run contains at most one
// slot per column. Two runs may never swap order between adjacent columns.
// In particular, keep the middle of long wires straight across empty ranks.
function align(layers) {
  const blocks = [];
  for (const column of layers) {
    const chosen = [];
    const candidates = [];
    for (const v of column) {
      const singleParent = v.card && v.in.filter((p) => p.v.card).length === 1;
      for (const { v: u, w } of v.in) {
        const only = u.out.length === 1 && v.in.length === 1;
        const continuation = u.card && u.out.length === 1 && singleParent;
        if (only || continuation) {
          const priority = (!v.card && !u.card ? 6 : v.card && u.card ? 4 : 0) + w;
          candidates.push({ u, v, priority });
        }
      }
    }
    for (const pair of candidates.sort((a, b) => b.priority - a.priority)) {
      const { u, v } = pair;
      if (chosen.some((p) => (u.order - p.u.order) * (v.order - p.v.order) <= 0)) continue;
      v.block = u.block;
      chosen.push(pair);
    }
    for (const u of column) {
      if (!u.block) {
        u.block = { slots: [], above: [], below: [], y: 0 };
        blocks.push(u.block);
      }
      u.block.slots.push(u);
    }
    for (let i = 1; i < column.length; i++) {
      const a = column[i - 1],
        b = column[i];
      const gap = a.half + b.half;
      b.block.above.push({ peer: a.block, gap });
      a.block.below.push({ peer: b.block, gap });
    }
  }

  // Compact from both boundaries. This centers shorter branches in the space
  // left by taller neighbors, without constraining the aspect ratio.
  for (const b of blocks) b.pending = b.above.length;
  const order = blocks.filter((b) => !b.pending);
  for (const b of order) {
    for (const { peer, gap } of b.below) {
      peer.y = Math.max(peer.y, b.y + gap);
      peer.pending--;
      if (!peer.pending) order.push(peer);
    }
  }
  if (order.length !== blocks.length) throw Error('inconsistent vertical order');
  const reverse = [...order].reverse();
  const bottom = Math.max(...order.map((b) => b.y));
  for (const b of reverse) {
    let high = bottom;
    for (const { peer, gap } of b.below) high = Math.min(high, peer.high - gap);
    b.high = high;
    b.y = (b.y + high) / 2;
  }
  // Center forks and joins on their neighbors, respecting the gaps above and
  // below. Edges within a straight run cannot pull it toward either end.
  for (let pass = 0; pass < 24; pass++) {
    for (const b of pass % 2 ? reverse : order) {
      let target = 0,
        weight = 0;
      for (const u of b.slots) {
        for (const side of [u.in, u.out]) {
          let lo = Infinity,
            hi = -Infinity,
            mass = 0;
          for (const { v, w } of side) {
            if (v.block === b) continue;
            lo = Math.min(lo, v.block.y);
            hi = Math.max(hi, v.block.y);
            mass = Math.max(mass, w);
          }
          if (mass) {
            target += mass * (lo + hi) / 2;
            weight += mass;
          }
        }
      }
      if (!weight) continue;
      b.y = target / weight;
      for (const { peer, gap } of b.above) b.y = Math.max(b.y, peer.y + gap);
      for (const { peer, gap } of b.below) b.y = Math.min(b.y, peer.y - gap);
    }
  }
  for (const b of blocks) for (const u of b.slots) u.y = b.y;
}

// A long edge gets a narrow transit slot in each intermediate column. This
// gives the crossing minimizer room to route it clear of unrelated cards.
function component(ids, edges, ranks, returns, points, routes, top) {
  const columns = [];
  const slot = (rank, half) => {
    const u = { rank, half, card: half > 0.5, in: [], out: [], y: 0 };
    (columns[rank] ??= []).push(u);
    return u;
  };
  const lookup = new Map(ids.map((id) => [id, slot(ranks.get(id), 0.61)]));
  const links = [];
  let budget = 24000;
  for (const e of edges) {
    const back = returns.has(key(e));
    const a = lookup.get(back ? e.to : e.from),
      b = lookup.get(back ? e.from : e.to);
    const count = b.rank - a.rank - 1;
    const link = { e, a, b, back, bends: [], outer: count > budget };
    links.push(link);
    if (link.outer) continue;
    budget -= count;
    const w = e.type === 'refs' ? 1 : 3;
    let u = a;
    for (let k = a.rank + 1; k <= b.rank; k++) {
      const v = k === b.rank ? b : slot(k, 0.14);
      if (v !== b) link.bends.push(v);
      u.out.push({ v, w });
      v.in.push({ v: u, w });
      u = v;
    }
  }
  const layers = orderLayers(columns);
  align(layers);
  const low = Math.min(...layers.map((row) => row[0].y));
  const high = Math.max(...layers.map((row) => row.at(-1).y));
  const y = (u) => round(top + u.y - low);
  const x = (u) => round(u.rank * 1.12);
  for (const [id, u] of lookup) points.set(id, { x: x(u), y: y(u) });
  const safe = (W / 2 + 23) / DX;
  let outer = false;
  for (const { e, a, b, back, bends, outer: bypass } of links) {
    const route = { ports: 'rl' };
    if (back) route.undirected = true;
    if (bends.length || bypass || back) {
      const via = [[round(x(a) + safe), y(a)]];
      if (bypass) {
        // A bounded outside lane for exceptionally dense input.
        outer = true;
        const lane = round(top + high - low + 0.92);
        via.push([round(x(a) + 0.56), lane], [round(x(b) - 0.56), lane]);
      } else if (back && !bends.length) {
        // Reciprocal context would otherwise sit exactly on top of the
        // forward link, making the two indistinguishable.
        const lane = round(Math.max(y(a), y(b)) + 0.43);
        via.push([round(x(a) + 0.5), lane], [round(x(b) - 0.5), lane]);
      }
      for (const u of bends) via.push([round(x(u) - safe), y(u)], [round(x(u) + safe), y(u)]);
      via.push([round(x(b) - safe), y(b)]);
      route.via = via.filter(([, v], i) => via[i - 1]?.[1] !== v || via[i + 1]?.[1] !== v);
    }
    routes.set(key(e), route);
  }
  return top + high - low + (outer ? 2.95 : 2.1);
}

export function projectLayout(frame) {
  const nodes = [...frame.nodes].sort((a, b) => Number(b.root) - Number(a.root) || compare(a.id, b.id));
  const edges = [...frame.edges].sort((a, b) => compare(a.from, b.from) || compare(a.to, b.to));
  const { ranks, returns } = rank(nodes, edges);
  const points = new Map(),
    routes = new Map();
  const adjacent = new Map(nodes.map((n) => [n.id, []]));
  for (const e of edges) {
    adjacent.get(e.from).push(e);
    adjacent.get(e.to).push(e);
  }
  let top = 0;
  for (const n of nodes) {
    if (points.has(n.id)) continue;
    const ids = new Set([n.id]),
      local = new Set();
    for (const id of ids) {
      for (const e of adjacent.get(id)) {
        ids.add(e.from);
        ids.add(e.to);
        local.add(e);
      }
    }
    top = component([...ids], [...local], ranks, returns, points, routes, top);
  }
  return { points, routes };
}

// Project the current visible groups before assigning columns. This is also the
// entry point for interactive canvases, including intermediate zoom states.
export function layoutView(spec, graph, metrics) {
  const { id, title, initial, groups = [] } = spec;
  const { ids, edges, internal } = projectView(spec, graph);
  for (const e of edges) e.section = e.raw.some((i) => graph[i].rel === 'section');
  if (!ids.length) throw Error('empty document view');
  const { points, routes } = projectLayout({ nodes: ids.map((id, i) => ({ id, root: i === 0 })), edges });
  const ns = ids.map((id) => ({ id, ...points.get(id), ...spec.labels?.[id] }));
  const es = edges.map(({ from, to, type, raw }) => {
    const { via, undirected } = routes.get(JSON.stringify([from, to, type]));
    return {
      a: undirected ? to : from,
      b: undirected ? from : to,
      via,
      undirected,
      raw,
      pinned: type === 'uses',
    };
  });
  const view = {
    id,
    title,
    ns,
    es,
    internal,
    groups,
    initial: groups.find((g) => g.members.includes(initial))?.id || initial || ids[0],
  };
  if (!viewFlowsRight(view, metrics)) throw Error('Invalid left-to-right view');
  return view;
}
