// Positions are in graph units. Test the actual ports in pixels, before the
// viewport transform. A small shift between card centers can still point down.
export const documentCard = { width: 186, step: 257 };

export function routeAdvances(from, to, via = [], { width, step } = documentCard) {
  if (!(width > 0 && step > 0) || !Number.isFinite(width + step)) return false;
  if (!Number.isFinite(from) || !Number.isFinite(to) || !Array.isArray(via)) return false;
  let x = from * step + width / 2;
  for (const point of via) {
    if (!Array.isArray(point) || point.length !== 2 || !point.every(Number.isFinite)) return false;
    const next = point[0] * step;
    if (next <= x) return false;
    x = next;
  }
  return to * step - width / 2 > x;
}

// Strictly increasing x is a topological ordering of the directed edges.
// Neutral references already have their endpoints in drawing order here.
export function viewFlowsRight({ ns, es }, metrics = documentCard) {
  const x = new Map(ns.map((n) => [n.id, n.x]));
  return (
    x.size === ns.length &&
    ns.every((n) => Number.isFinite(n.x) && Number.isFinite(n.y)) &&
    es.every((e) =>
      !(e.undirected && e.pinned) && routeAdvances(x.get(e.a), x.get(e.b), e.via, metrics),
    )
  );
}
