// A subgraph of the input, never a new relationship. IDs are opaque and
// ordering is for serialization only. Edge numbers refer to the current input.
const common = new Set((
  'the and for that from with how why when where who which what this was were are did does can could into ' +
  'about have has had will would should there their our not report decision question result task goal'
).split(' '));

function terms(text, stop) {
  const tokens = text.normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '').match(/[\p{L}\p{N}]{3,}/gu) ?? [];
  return new Set(tokens.filter(t => /\p{L}/u.test(t) && !stop.has(t)));
}

function overlaps(a, b, needed = 1) {
  if (a.size > b.size) return overlaps(b, a, needed);
  for (const word of a) if (b.has(word) && --needed === 0) return true;
  return false;
}

// Only explicit dependencies and named substantive references are traversable.
// An order-only reference needs an explanation. Context, versions and generic
// references cannot turn separate pieces of evidence into a chain.
const relations = new Set(['reviews', 'answers', 'requests', 'checks', 'implements', 'supports', 'explains', 'resolves', 'reports', 'evidence']);
function usable({ type, rel, txt }) {
  if (type === 'uses') return !rel || rel === 'input';
  return type === 'refs' && (relations.has(rel) || (rel === 'follows' && !!txt?.trim()));
}

// Iterative Kosaraju. Remove reference-only arcs inside a cycle first.
// In a second pass, withhold any remaining cyclic dependencies as a set.
function removeCycles(out, referencesOnly = true) {
  const back = new Map(), order = [], seen = new Set();
  for (const id of out.keys()) back.set(id, []);
  for (const [a, next] of out) for (const b of next.keys()) back.get(b).push(a);
  for (const root of out.keys()) {
    if (seen.has(root)) continue;
    const stack = [[root, false]];
    while (stack.length) {
      const [id, finish] = stack.pop();
      if (finish) { order.push(id); continue; }
      if (seen.has(id)) continue;
      seen.add(id);
      stack.push([id, true]);
      for (const b of out.get(id).keys()) if (!seen.has(b)) stack.push([b, false]);
    }
  }
  const component = new Map();
  for (const root of order.reverse()) {
    if (component.has(root)) continue;
    const stack = [root];
    while (stack.length) {
      const id = stack.pop();
      if (component.has(id)) continue;
      component.set(id, root);
      for (const a of back.get(id)) stack.push(a);
    }
  }
  let checkDependencies = false;
  for (const [a, next] of out) {
    for (const [b, arc] of next) {
      if (component.get(a) !== component.get(b)) continue;
      if (referencesOnly && arc.required) checkDependencies = true;
      else next.delete(b);
    }
  }
  if (checkDependencies) removeCycles(out, false);
}

// Question discovery and path recovery must agree on which relationships
// are admissible. Preserve every source record, including parallel citations.
export function evidenceGraph(articles, links) {
  const out = new Map(), goals = new Set();
  for (const { id, kind } of articles) {
    if (typeof id !== 'string' || out.has(id)) throw new TypeError('Expected unique string IDs');
    out.set(id, new Map());
    if (kind === 'goal') goals.add(id);
  }
  links.forEach((link, index) => {
    const { a, b } = link;
    if (!out.has(a) || !out.has(b) || goals.has(a) || goals.has(b) || !usable(link)) return;
    const next = out.get(a);
    if (!next.has(b)) next.set(b, { a, b, indices: [], required: false });
    const arc = next.get(b);
    arc.indices.push(index);
    if (link.type === 'uses') arc.required = true;
  });
  removeCycles(out);
  return out;
}

// Already connected anchors form one starting segment. Direction is ignored
// only to find these segments, never when walking across a gap.
function segments(neighbors) {
  const seen = new Set(), groups = [];
  for (const id of neighbors.keys()) {
    if (seen.has(id)) continue;
    const group = [id];
    seen.add(id);
    for (const a of group) {
      for (const b of neighbors.get(a)) if (!seen.has(b)) {
        seen.add(b);
        group.push(b);
      }
    }
    groups.push(group);
  }
  return groups;
}

// One pass from the original anchors. At most two missing articles per
// starting segment. Stop at the first anchor layer, even if it is ambiguous.
// A tie at an intermediate vertex propagates to that destination. A gap
// there need not veto an independent, unique path to a different anchor.
function bridge(group, anchors, out) {
  const seen = new Set(group);
  let layer = new Map(group.map(id => [id, []]));
  for (let distance = 1; distance <= 3 && layer.size; distance++) {
    const next = new Map();
    for (const [a, path] of layer) {
      for (const [b, arc] of out.get(a)) {
        if (seen.has(b)) continue;
        next.set(b, next.has(b) || path === null ? null : [...path, arc]);
      }
    }
    const hits = [];
    for (const [id, path] of next) {
      seen.add(id);
      if (anchors.has(id)) hits.push(path);
    }
    if (hits.length) {
      const candidates = hits.filter(path => path !== null);
      return candidates.length === 1 ? candidates[0] : null;
    }
    layer = next;
  }
  return null;
}

export function recoverPath({ articles, links, question, anchors, ignoreWords = [] }) {
  const anchored = anchors !== undefined;
  if (anchored && (!Array.isArray(anchors) || anchors.some(id => typeof id !== 'string')))
    throw new TypeError('Expected an array of string IDs');
  if (anchored && !anchors.length) return { members: [], edges: [] };

  const stop = new Set([...common, ...ignoreWords]);
  const query = terms(question, stop), words = new Map();
  for (const { id, title, lead, body } of articles) {
    if (typeof id !== 'string' || words.has(id)) throw new TypeError('Expected unique string IDs');
    words.set(id, terms([title, lead, body].join(' '), stop));
  }

  // Text-only control. Require two distinct terms unless the query has just
  // one. No corpus-wide ranking, recency or automatic expansion of text hits.
  const seeds = new Set();
  if (anchored) {
    for (const id of anchors) if (words.has(id)) seeds.add(id);
  } else if (query.size) {
    for (const { id, kind } of articles) {
      if (kind !== 'goal' && overlaps(query, words.get(id), Math.min(2, query.size))) seeds.add(id);
    }
  }

  const members = new Set(seeds), edges = [];
  const keep = arc => {
    members.add(arc.a);
    members.add(arc.b);
    for (const i of arc.indices) edges.push(i);
  };
  if (seeds.size > 1) {
    const out = evidenceGraph(articles, links);
    const neighbors = new Map([...seeds].map(id => [id, []]));
    for (const a of seeds) for (const [b, arc] of out.get(a)) if (seeds.has(b)) {
      keep(arc);
      neighbors.get(a).push(b);
      neighbors.get(b).push(a);
    }

    if (anchored) for (const group of segments(neighbors)) {
      const path = bridge(group, seeds, out);
      if (!path) continue;
      const left = words.get(path[0].a), right = words.get(path.at(-1).b);
      // Topology alone cannot justify switching subjects. Each interior step
      // needs a question term or lexical support from both endpoint articles.
      const supported = path.slice(1).every(({ a }) => {
        const step = words.get(a);
        return overlaps(step, query) || (overlaps(step, left) && overlaps(step, right));
      });
      if (supported) for (const arc of path) keep(arc);
    }
  }
  const result = { members: [...members].sort(), edges: [...new Set(edges)].sort((a, b) => a - b) };
  if (anchored) {
    const missing = [...new Set(anchors.filter(id => !words.has(id)))].sort();
    if (missing.length) result.missing = missing;
  }
  return result;
}
