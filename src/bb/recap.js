// Project-panel navigation. Keep paths in article space until the canvas
// projects them onto its current (possibly folded) view.
const grounds = new Set(['input', 'uses', 'answers', 'requests', 'reviews', 'checks', 'implements', 'supersedes', 'supports']);
const edition = (id, revision) => JSON.stringify([id, revision]);

export function recapRows(slice, initial) {
  // The map order is editorial. It is not a timeline. Never infer approval,
  // deployment or a date from a completed task or from its position.
  const docs = slice.docs.slice().reverse();
  const check = n => !!n.freshness && n.freshness !== 'current';
  const pending = n => n.kind !== 'goal' &&
    (['active', 'me', 'them', 'pause'].includes(n.state) ||
      (n.kind === 'question' && !['done', 'cancel'].includes(n.state)));
  const open = docs.filter(n => pending(n) || check(n));
  const focus = docs.find(n => n.id === initial) || docs[0];
  const picks = [];
  function add(n) {
    if (n && !picks.includes(n) && n.state !== 'cancel' && picks.length < 3) picks.push(n);
  }
  if (!pending(focus) && focus.kind !== 'goal') add(focus);
  add(docs.find(n => n.kind === 'decision' && check(n)));
  for (const kind of ['decision', 'synthesis', 'decision', 'report']) {
    if (kind === 'report' && picks.length >= 2) continue;
    add(docs.find(n => n.kind === kind && n.state !== 'cancel' && !picks.includes(n)));
  }
  if (!picks.length && !pending(focus)) add(focus);
  const rest = open.filter(n => !picks.includes(n));
  rest.sort((a, b) => Number(check(b)) - Number(check(a)));
  const changed = open.find(check);
  return { focus, picks, rest, changed, open: docs.filter(pending).length };
}

export function recapIndex(model, frame, slice, okf) {
  const map = model.frames[frame];
  const current = new Map(), versions = new Map(), names = new Map(), frames = new Map();
  function put(doc, at, active) {
    const key = at + ':' + edition(doc.id, doc.revision);
    const row = { key, doc, frame: at, active };
    versions.set(key, row);
    if (!frames.has(at)) frames.set(at, new Map());
    frames.get(at).set(edition(doc.id, doc.revision), row);
    if (active) current.set(doc.id, row);
    if (okf && doc.okf) names.set(doc.okf.id, doc.id);
  }
  // Only previously included frames and an explicitly authorised OKF index
  // can supply history. A link alone never authorises reading a file.
  if (okf) {
    for (const doc of model.okf.history) put(doc, frame, false);
  } else {
    for (let i = 0; i < frame; i++) {
      if (model.frames[i].key !== map.key) continue;
      for (const doc of model.frames[i].nodes) if (slice.available(doc.id)) put(doc, i, false);
    }
  }
  for (const doc of slice.docs) put(doc, frame, true);
  function pinned(id, revision, at) {
    for (let i = at; i >= 0; i--) {
      const found = frames.get(i)?.get(edition(id, revision));
      if (found) return found;
    }
  }
  // Only current links in a recorded map have an explicit type. A historical
  // row can still lead to an article without claiming a wire from this frame.
  const typed = okf && slice.docs.some(d => d.okf.links.some(l => l.type !== undefined));
  const incoming = new Map();
  slice.graph.forEach((edge, index) => {
    if (edge.type !== 'uses' && !grounds.has(edge.rel)) return;
    if (!incoming.has(edge.b)) incoming.set(edge.b, []);
    incoming.get(edge.b).push({ ...edge, index });
  });

  function inputs(row) {
    const { doc } = row;
    let edges = incoming.get(doc.id) || [];
    if (okf) {
      const visible = edges;
      edges = doc.okf.links.filter(l => l.role === 'input' && l.h).map(l => {
        const a = names.get(l.id);
        // The incoming bucket already fixes the destination.
        const match = visible.find(e => e.a === a && e.rel === l.role &&
          e.edition === l.h && (!typed || e.type === l.type));
        return { a, edition: l.h, name: l.id, index: match ? match.index : undefined };
      });
    } else if (!row.active) {
      // Only a matching source, relationship and edition in the current
      // frame can carry the historical highlight.
      const visible = edges;
      edges = model.frames[row.frame].graph.filter(e => e.b === doc.id && slice.available(e.a) &&
        (e.type === 'uses' || grounds.has(e.rel))).map(e => ({
          ...e,
          index: visible.find(v => e.edition && v.a === e.a && v.edition === e.edition && v.rel === e.rel)?.index,
        }));
    }
    const entries = new Map();
    for (const e of edges) {
      const now = current.get(e.a);
      const original = !row.active && !okf ? model.frames[row.frame].nodes.find(n => n.id === e.a) : now?.doc;
      const cited = pinned(e.a, e.edition || original?.revision, row.frame);
      const key = edition(e.a ?? e.name, e.edition || cited?.doc.revision);
      if (!entries.has(key)) entries.set(key, { key, now, cited, name: e.name ?? e.a, edges: [] });
      if (e.index !== undefined) entries.get(key).edges.push(e.index);
    }
    return [...entries.values()];
  }

  function trace(root) {
    const visited = new Set(), members = new Set(), edges = new Set(), todo = [root];
    while (todo.length) {
      const row = todo.pop();
      if (visited.has(row.key)) continue;
      visited.add(row.key);
      if (current.has(row.doc.id)) members.add(row.doc.id);
      for (const input of inputs(row)) {
        if (!input.cited) continue;
        for (const index of input.edges) edges.add(index);
        todo.push(input.cited);
      }
    }
    return { members: [...members], edges: [...edges] };
  }
  return { current, versions, inputs, trace };
}
