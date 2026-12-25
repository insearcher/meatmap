// Pure local bookkeeping. No model calls, storage service, clock, or git required.
import { createHash } from 'node:crypto';

export const digest = (value) => createHash('sha256').update(value).digest('hex').slice(0, 20);
const slug = /^[\p{L}\p{N}][\p{L}\p{N}_.-]{0,119}$/u;
const stamp = /^[0-9a-f]{20}$/;
const fields = new Set([
  'id',
  'kind',
  'state',
  'by',
  'source',
  'answer',
  'uses',
  'refs',
  'ask',
  'checked',
  'track',
  'reason',
  'soft',
  'needs',
]);
const states = new Set(['active', 'done', 'me', 'them', 'pause', 'cancel', 'idea']);
const kinds = new Set(['goal', 'idea', 'task', 'result', 'decision', 'question']);
export const tokens = (value) => (value ? value.split(',').map((s) => s.trim()) : []);
const insist = (valid, msg) => {
  if (!valid) throw Error(msg);
};
const unique = (list) => [...new Set(list)];

// One key per line, optional double-quoted JSON strings. This is intentionally not general YAML.
export function readNote(file, text) {
  const checkField = (ok, why) => insist(ok, file + ': ' + why);
  checkField(typeof text === 'string' && !text.includes('\0'), 'expected UTF-8 Markdown');
  const raw = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  checkField(!/^(?:<{7} |={7}$|>{7} )/m.test(raw), 'unresolved merge conflict');
  const head = raw.match(/^---\n([\s\S]*?)\n---[ \t]*\n/);
  const meta = Object.create(null);
  if (raw.startsWith('---\n')) checkField(head, 'missing front matter delimiter');
  for (const line of (head?.[1] || '').split('\n')) {
    if (!line.trim() || line.trimStart().startsWith('#')) continue;
    const m = /^([a-z]+):[ \t]*(.*)$/.exec(line);
    checkField(m && fields.has(m[1]), 'unknown or malformed field ' + line.split(':')[0].slice(0, 30));
    const k = m[1];
    checkField(!Object.hasOwn(meta, k), 'duplicate ' + k);
    let s = m[2].trim();
    if (s.startsWith('"')) {
      try {
        s = JSON.parse(s);
      } catch {
        throw Error(file + ': invalid quoted ' + k);
      }
    }
    checkField(typeof s === 'string' && s.trim() && !/[\r\n\x00]/.test(s), 'empty or multiline ' + k);
    meta[k] = s;
  }
  const id = meta.id || file.replace(/\.md$/i, '');
  const kind = meta.kind || 'result',
    state = meta.state || (kind === 'idea' ? 'idea' : 'active');
  checkField(slug.test(id), 'invalid stable id');
  checkField(kinds.has(kind) && states.has(state), 'unknown kind or state');
  checkField(!meta.soft || ['true', 'false'].includes(meta.soft), 'soft must be true or false');
  const body = raw.slice(head?.[0].length || 0).trim();
  const match = body.match(/^#\s+([^\n]+)(?:\n|$)/);
  checkField(match && match[1].trim(), 'expected # Title');
  const uses = tokens(meta.uses).map((s) => {
    const [target, pin, ...rest] = s.split('@');
    checkField(
      slug.test(target) && !rest.length && (pin === undefined || stamp.test(pin)),
      'invalid uses entry ' + s,
    );
    return { target, pin: pin || null };
  });
  const refs = tokens(meta.refs);
  checkField(
    refs.every((x) => slug.test(x)),
    'invalid reference',
  );
  const links = [...uses.map((s) => s.target), ...refs];
  checkField(unique(links).length === links.length && !links.includes(id), 'duplicate or self link');
  const sources = tokens(meta.source);
  checkField(sources.every(Boolean) && unique(sources).length === sources.length, 'empty or duplicate source');
  // A review changes the pins only. It must not in itself invalidate a dependent.
  // Changes to the stated facts or the set of premises DO require a new check.
  const revision = digest(
    JSON.stringify([
      id,
      kind,
      state,
      meta.by || '',
      meta.needs || '',
      sources.slice().sort(),
      meta.answer || '',
      uses.map((s) => s.target).sort(),
      meta.ask || '',
      meta.reason || '',
      body,
    ]),
  );
  return {
    id,
    file,
    title: match[1].trim(),
    note: body.slice(match[0].length).trim(),
    kind,
    state,
    by: meta.by || '',
    sources,
    answer: meta.answer || '',
    uses,
    refs,
    revision,
    track: meta.track,
    ask: meta.ask || '',
    reason: meta.reason || '',
    needs: meta.needs || '',
    soft: meta.soft === 'true',
    checked: meta.checked || '',
    content: digest(text),
  };
}

export function inspect(files, inbox = []) {
  const nodes = [...files]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([file, text]) => readNote(file, text));
  insist(nodes.length, 'no Markdown notes in directory');
  const index = new Map(),
    edges = [];
  for (const n of nodes) {
    insist(!index.has(n.id), 'duplicate id ' + n.id);
    index.set(n.id, n);
  }
  const order = [],
    open = new Set(),
    done = new Set();
  function visit(n) {
    if (done.has(n.id)) return;
    if (open.has(n.id))
      throw Error('dependency cycle: ' + [...[...open].slice([...open].indexOf(n.id)), n.id].join(' -> '));
    open.add(n.id);
    for (const input of n.uses) {
      const dep = index.get(input.target);
      if (dep) visit(dep);
      input.current = dep?.revision || null;
      input.condition = !dep
        ? 'missing'
        : input.pin === null
          ? 'new'
          : dep.revision === input.pin
            ? 'same'
            : 'changed';
      if (dep) edges.push({ from: dep.id, to: n.id, type: 'uses', condition: input.condition });
    }
    for (const ref of n.refs) {
      if (index.has(ref)) edges.push({ from: ref, to: n.id, type: 'refs' });
    }
    // A changed claim arrives only one hop at a time. Downstream work is held,
    // never rewritten, until every upstream claim has a current review.
    n.blockedBy = n.uses
      .map((u) => index.get(u.target))
      .filter((d) => d && d.freshness !== 'current')
      .map((d) => d.id);
    const missing = n.uses.some((i) => i.condition === 'missing');
    const changed = n.uses.some((i) => i.condition !== 'same');
    n.freshness = missing ? 'missing' : n.blockedBy.length ? 'blocked' : changed ? 'review' : 'current';
    n.reviewer = n.freshness === 'review' ? (n.kind === 'decision' ? 'person' : 'agent') : null;
    n.ticket =
      n.freshness === 'review'
        ? digest(JSON.stringify([n.content, n.uses.map((i) => [i.target, i.current])]))
        : null;
    n.depth = 1 + Math.max(-1, ...n.uses.map((u) => index.get(u.target)?.depth ?? -1));
    open.delete(n.id);
    done.add(n.id);
    order.push(n);
  }
  for (const n of nodes) visit(n);
  const linked = new Set(nodes.flatMap((n) => [...n.sources, ...[n.answer, n.checked].filter(Boolean)]));
  const prompts = unique(inbox).map((line) => {
    const [key, id, ...label] = line.trim().split(/\s+/);
    insist(
      key && !key.includes(',') && (!id || slug.test(id)),
      'inbox.txt: expected a source, optional note id and label',
    );
    const title = label.join(' ');
    const n = index.get(id);
    let issue = null;
    if (!id) issue = linked.has(key) ? null : 'unlinked';
    else if (!n) issue = 'unassigned';
    else if (!n.sources.includes(key)) issue = 'wrong-source';
    else if (['done', 'cancel'].includes(n.state)) {
      const answer = n.answer || (n.kind === 'decision' ? n.checked : '');
      if (!answer || answer === key) issue = 'no-answer';
    }
    return { key, id, title, issue, state: n?.state };
  });
  const gaps = prompts.filter((p) => p.issue);
  const unlinked = unique(gaps.map((p) => p.key).filter((key) => !linked.has(key)));
  const missingRefs = nodes.flatMap((n) =>
    n.refs.filter((r) => !index.has(r)).map((target) => ({ node: n.id, target })),
  );
  const queue = order
    .filter((n) => n.freshness === 'review')
    .map((n) => ({
      id: n.id,
      reviewer: n.reviewer,
      ticket: n.ticket,
      changes: n.uses.filter((u) => u.condition !== 'same'),
    }));
  const missing = order.filter((n) => n.freshness === 'missing').map((n) => n.id);
  const blocked = order.filter((n) => n.freshness === 'blocked').map((n) => n.id);
  const waiting = order
    .filter((n) => (n.state === 'me' && n.freshness === 'current') || n.reviewer === 'person')
    .map((n) => n.id);
  const pending = !!(queue.length || missing.length || gaps.length || missingRefs.length);
  return { nodes, edges, queue, missing, blocked, waiting, prompts, gaps, unlinked, missingRefs, pending };
}

export function inboxKeys(text) {
  return (text || '')
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter((s) => s && !s.startsWith('//'));
}

// The caller decides whether a finding is still sound. The engine cannot judge truth.
export function confirmed(files, id, ticket, evidence) {
  const graph = inspect(files),
    node = graph.nodes.find((n) => n.id === id);
  insist(node, 'unknown id ' + id);
  insist(node.freshness === 'review', 'cannot confirm ' + id + ' while ' + node.freshness);
  insist(ticket && node.ticket === ticket, 'stale review ticket. Re-read the note and its inputs');
  if (node.kind === 'decision')
    insist(
      evidence && !node.sources.includes(evidence) && node.checked !== evidence && node.answer !== evidence,
      'decision requires a new owner message reference via --evidence',
    );
  if (evidence)
    insist(!/[,\s"\x00-\x1f]/.test(evidence) && evidence.length <= 512, 'invalid evidence reference');
  const text = files.get(node.file),
    nl = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(nl),
    stop = lines.findIndex((s, i) => i > 0 && /^---\s*$/.test(s));
  const at = (k) => lines.findIndex((s, i) => i > 0 && i < stop && s.startsWith(k + ':'));
  insist(at('uses') > 0 && stop > 0, 'cannot update header');
  lines[at('uses')] = 'uses: ' + node.uses.map((u) => u.target + '@' + u.current).join(', ');
  if (evidence) {
    if (at('checked') > 0) lines[at('checked')] = 'checked: ' + evidence;
    else lines.splice(stop, 0, 'checked: ' + evidence);
  }
  const output = lines.join(nl),
    after = readNote(node.file, output);
  insist(after.revision === node.revision, 'review must not change the claim');
  return { file: node.file, text: output, before: text };
}
