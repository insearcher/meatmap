// Only for Canvas, after layout and stage filtering. A return reference
// already runs in drawing order. The graph indexed by raw keeps its direction.
function strength(e) {
  if (e.undirected) return 0;
  // A merged solid stroke can still be highlighted as a pinned input.
  const dashed = Object.hasOwn(e, 'dash') ? e.dash === '8 4' : e.pinned;
  return dashed ? 1 : 2;
}
const dashes = ['4 5', '8 4', undefined];

export function visibleWires(edges) {
  const pairs = new Map();
  for (const edge of edges) {
    const { a, b } = edge;
    const key = JSON.stringify(a < b ? [a, b] : [b, a]);
    if (!pairs.has(key)) pairs.set(key, []);
    pairs.get(key).push(edge);
  }

  return [...pairs.values()].map(lines => {
    // Keep an existing route, including its bends and arrowhead. Highlight
    // pinned inputs even when a solid line wins the stroke.
    const route = lines.reduce((best, e) => strength(e) > strength(best) ? e : best);
    return {
      ...route,
      dash: dashes[strength(route)],
      pinned: lines.some(e => e.pinned),
      raw: lines.length === 1 ? route.raw : lines.flatMap(e => e.raw).sort((a, b) => a - b),
    };
  });
}

// Lines that repeat a way the other arrows already show. An overview can leave
// them out without losing how one topic leads to another. Edges run in drawing
// order, so they never form a cycle.
export function detours(edges) {
  const next = new Map();
  for (const e of edges) {
    if (e.undirected) continue;
    if (!next.has(e.a)) next.set(e.a, new Set());
    next.get(e.a).add(e.b);
  }
  return new Set(edges.filter(({ a, b }) => {
    const queue = [...next.get(a) ?? []].filter(id => id !== b), seen = new Set(queue);
    for (const id of queue) for (const to of next.get(id) ?? []) {
      if (to === b) return true;
      if (!seen.has(to)) { seen.add(to); queue.push(to); }
    }
    return false;
  }));
}
