import { createHash } from 'node:crypto';
import { marked } from 'marked';
import { z } from 'zod';
import { articleLimit, extractIndex, limit, queryLimit, type ArticleKey } from './snapshot';
import { layoutView } from './skills/meatmap/scripts/shared/core/overview.mjs';
import { topological } from './skills/meatmap/scripts/shared/core/projection.mjs';
import { id as validSlug } from './skills/meatmap/scripts/shared/core/fields.mjs';
import { articleText } from './skills/meatmap/scripts/shared/core/document-search.mjs';
import { norm } from './skills/meatmap/scripts/shared/core/model.mjs';

const sha = (data: Uint8Array | string) => createHash('sha256').update(data).digest('hex');
const digest = z.string().regex(/^[0-9a-f]{64}$/);
const project = z.string().regex(/^[a-z0-9-]{1,64}$/);
const oid = z.string().regex(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/);
const plain = z.string().refine(s => !s.includes('\0') && Buffer.from(s).toString() === s);
const id = plain.refine(s => !!s.trim());
const link = z.strictObject({
  id, role: plain, reason: plain, type: z.enum(['uses', 'refs']).optional(),
  h: z.union([z.literal(''), digest, plain.refine(s => s.startsWith('missing:'))]),
});
const article = z.strictObject({
  id, h: digest, sha256: digest, body: digest, title: plain.refine(s => !/[\r\n]/.test(s)),
  by: plain, role: plain, state: plain, decisionDate: plain, refs: z.array(id), links: z.array(link),
});
// Only a paired Meat Map archive has an explicit distinction between a
// reference and a dependency. Layout is always computed locally.
const recordedView = z.strictObject({
  id, title: plain, order: z.array(id).min(1).max(1000), initial: id.optional(),
  groups: z.array(z.strictObject({ id, members: z.array(id).max(1000) })).max(1000).optional(),
  labels: z.record(id, z.strictObject({ short: plain.optional(), tiny: plain.optional() })).optional(),
});
const schema = z.strictObject({
  schema: z.literal('meatmap-okf/1'), project, ref: oid,
  recordedAt: z.iso.datetime().refine(s => s.endsWith('Z') && s[16] === ':'),
  current: z.array(article).min(1).max(1000), history: z.array(article),
  recorded: z.strictObject({
    title: plain, initial: id, views: z.array(recordedView).min(1).max(32),
    cards: z.array(z.strictObject({
      id, short: plain, tiny: plain, freshness: z.enum(['current','missing','review','blocked']),
    })).max(1000),
    startFolded: z.boolean().optional(),
    paths: z.array(z.strictObject({
      id, title: plain, tag: plain, desc: plain.optional(), members: z.array(id).min(2).max(1000),
    })).max(32).optional(),
  }).optional(),
});
export const pin = z.strictObject({ project, ref: oid, stamp: digest });
const exact = z.strictObject({ stamp: digest, id, h: z.union([digest, plain.refine(s => s.startsWith('missing:'))]) });
export const documentKey = z.strictObject({
  stamp: digest, frame: z.literal(0), project: id, id, revision: digest, article: digest,
});
export const queryKey = z.strictObject({
  stamp: digest, frame: z.literal(0), project: id, step: z.literal(1),
  query: z.string().trim().min(1).max(queryLimit),
});
export type Approval = z.infer<typeof pin>;
type Row = z.infer<typeof article>;
type Link = z.infer<typeof link>;
type Index = z.infer<typeof schema>;
export type ReadBytes = (relative: string, maxBytes: number, signal?: AbortSignal) => Promise<Uint8Array>;
type Failure = 'invalid' | 'stale' | 'unavailable' | 'large' | 'cycle';
class FailureCode extends Error {
  constructor(readonly status: Failure) { super(status); }
}
function stop(code: Failure): never { throw new FailureCode(code); }
async function safe<T>(work: () => Promise<T>) {
  try { return await work(); }
  catch (e) { return { status: e instanceof FailureCode ? e.status : 'unavailable' as const }; }
}
const pair = (row: { id: string; h: string }) => JSON.stringify([row.id, row.h]);
const pinned = (l: Link) => !!l.h && !l.h.startsWith('missing:');
const roles = new Set(['report','task','decision','topic','synthesis','question','goal','idea']);
const states = new Set(['active','pause','cancel','done','me','them','idea']);

// Keep the original opaque identifiers in okf metadata. Only the BB wire
// protocol and layout require slugs. Never interpolate an ID in a file name.
function projectIndex(data: Index, stamp: string) {
  const { current, history, recorded, ...header } = data;
  const now = new Map(current.map(r => [r.id, r]));
  const rows = [...current, ...history];
  const editions = new Map(rows.map(r => [pair(r), r]));
  if (now.size !== current.length || editions.size !== rows.length) stop('invalid');
  const ids = [...new Set(rows.map(r => r.id))];
  const aliases = new Map(ids.map(k => [k, validSlug(k) ? k : 'okf_' + sha(k)]));
  if (new Set(aliases.values()).size !== ids.length) stop('invalid');
  const key = validSlug(data.project) ? data.project : 'okf-' + data.project;
  // A body is reachable only from a current record or a chain of exact pins.
  // A broken pin stays broken, even if a different edition has the same ID.
  const reachable = new Set(current.map(pair));
  for (const p of reachable) {
    for (const l of editions.get(p)!.links)
      if (pinned(l) && editions.has(pair(l))) reachable.add(pair(l));
  }
  if (reachable.size !== rows.length) stop('invalid');
  const entry = (r: Row) => ({
    id: aliases.get(r.id)!, title: r.title.trim() ? r.title : 'Untitled',
    revision: r.h, article: r.body, okf: r,
  });
  const targets = new Map(rows.map(r => [pair({ id: aliases.get(r.id)!, h: r.h }), r]));
  const graph: Array<{a:string; b:string; rel:string; txt:string; type:'uses'|'refs'; edition?:string}> = [];
  if (history.some(row => row.links.some(l => l.type !== undefined))) stop('invalid');
  if (recorded && (!now.has(recorded.initial) || recorded.cards.length !== current.length ||
      current.some((row, i) => !validSlug(row.id) || recorded.cards[i].id !== row.id))) stop('invalid');
  const dependencies: string[][] = [];
  const nodes = current.map((r, i) => {
    const n = entry(r);
    const uses = new Map<string, {id:string; edition:string; basis:string}>();
    let freshness = 'current';
    for (const l of r.links) {
      const upstream = now.get(l.id);
      const old = editions.get(pair(l));
      const a = aliases.get(l.id);
      if (recorded) {
        if (!l.type || !upstream || !a || (l.h && !old)) stop('invalid');
        if (l.type === 'refs') {
          graph.push({ a, b: n.id, rel: l.role, txt: l.reason, type: 'refs', ...(l.h && { edition: l.h }) });
          continue;
        }
        if (l.role !== 'input' || !pinned(l) || uses.has(a)) stop('invalid');
      } else {
        // Generic OKF has no map profile. Keep its explicit pinned inputs
        // and leave role names and Markdown references as navigation.
        if (l.type !== undefined) stop('invalid');
        if (l.role !== 'input' || !l.h) continue;
      }
      if (upstream && a) dependencies.push([a, n.id]);
      if (!old || !upstream) freshness = 'missing';
      else if (upstream.h !== l.h && freshness !== 'missing') freshness = 'review';
      if (!upstream || !a || !pinned(l)) continue;
      graph.push({ a, b: n.id, rel: l.role, txt: l.reason, type: 'uses', edition: l.h });
      // v4 accepts only one uses record per input. The original ordered
      // list and every edition remain available in okf.links and graph.
      if (old && !uses.has(a)) uses.set(a, { id: a, edition: l.h, basis: old.body });
    }
    const kind = r.role.toLowerCase(), state = r.state.toLowerCase();
    return {
      ...n, no: i + 1, step: 1, short: n.title, tiny: n.title, by: r.by || '—',
      kind: roles.has(kind) ? kind : 'topic', ...(states.has(state) && { state }),
      basis: r.body, uses: [...uses.values()], sources: [], freshness,
      ...recorded?.cards[i],
    };
  });
  if (graph.length > 10000 || dependencies.length > 10000) stop('large');
  const order = nodes.map(n => n.id);
  try { topological(order, dependencies, 'Dependency cycle'); } catch { stop('cycle'); }
  const initial = recorded?.initial ?? nodes.find(n => n.kind === 'decision')?.id ?? order[0];
  if (recorded) {
    const main = recorded.views[0];
    if (new Set(recorded.views.map(spec => spec.id)).size !== recorded.views.length) stop('invalid');
    if (main.id !== 'main' || main.groups?.length || main.order.length !== order.length ||
        main.order.some((k, i) => k !== order[i])) stop('invalid');
    for (const spec of recorded.views)
      if (spec.order.some(k => !now.has(k)) || (spec.initial && !spec.order.includes(spec.initial))) stop('invalid');
  }
  const specs = recorded?.views ?? [{ id: 'main', title: 'Full map', order, initial }];
  const views = specs.map(spec => layoutView(spec, graph));
  const frame = {
    key, title: recorded?.title ?? data.project, initial, nodes, graph, views,
    ...(recorded?.paths && { paths: recorded.paths }),
    ...(recorded?.startFolded && { startFolded: true }),
    label: data.recordedAt, sha: data.ref, steps: [{ label: data.recordedAt, focus: initial }],
  };
  const model = { version: 4, format: 'documents', storage: 'bb', start: 0, frames: [frame],
    okf: { ...header, stamp, history: history.map(entry) } };
  const snapshot = extractIndex(JSON.stringify(model));
  if (Buffer.byteLength(snapshot) > limit) stop('large');
  return { snapshot, frame, editions, targets };
}

function utf8(bytes: Uint8Array) {
  try { return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes); }
  catch { stop('invalid'); }
}

// One instance per externally approved project/ref/index digest. All I/O
// comes from the trusted owner. No API accepts a path or a caller-selected ref.
export function createOkfReader(approval: Approval, readBytes: ReadBytes) {
  const approved = pin.parse(approval);
  let cached: ReturnType<typeof projectIndex> | undefined;
  async function bytes(name: string, max: number, signal?: AbortSignal) {
    signal?.throwIfAborted();
    const value = await readBytes(name, max, signal);
    signal?.throwIfAborted();
    if (value.byteLength > max) stop('large');
    return value;
  }
  async function checked(stamp: string, signal?: AbortSignal) {
    if (stamp !== approved.stamp) stop('stale');
    const raw = await bytes('index.json', limit, signal);
    if (sha(raw) !== approved.stamp) stop('stale');
    if (!cached) {
      try {
        const input = schema.parse(JSON.parse(utf8(raw)));
        if (input.project !== approved.project || input.ref !== approved.ref) stop('stale');
        cached = projectIndex(input, stamp);
      } catch (e) {
        if (e instanceof FailureCode) throw e;
        stop('invalid');
      }
    }
    return cached;
  }
  async function body(row: Row, signal?: AbortSignal) {
    const raw = await bytes('bodies/' + row.body + '.md', articleLimit, signal);
    if (sha(raw) !== row.body) stop('invalid');
    return utf8(raw);
  }
  const ready = 'ready' as const;
  return {
    index: (stamp = approved.stamp, signal?: AbortSignal) => safe(async () => {
      const { snapshot } = await checked(stamp, signal);
      return { status: ready, stamp, snapshot };
    }),
    read: (request: z.infer<typeof exact>, signal?: AbortSignal) => safe(async () => {
      const q = exact.safeParse(request);
      if (!q.success) stop('invalid');
      const data = await checked(q.data.stamp, signal);
      const row = data.editions.get(pair(q.data));
      if (!row) stop('unavailable');
      return { status: ready, body: await body(row, signal) };
    }),
    document: (request: ArticleKey & {stamp:string}, signal?: AbortSignal) => safe(async () => {
      const q = documentKey.safeParse(request);
      if (!q.success) stop('invalid');
      const { stamp, project, id, revision, article } = q.data;
      const data = await checked(stamp, signal);
      const row = data.targets.get(pair({ id, h: revision }));
      if (data.frame.key !== project || !row || row.body !== article) stop('stale');
      const text = await body(row, signal);
      // The panel expects a Markdown heading. Verify raw bytes first.
      const display = '# ' + (row.title.trim() ? row.title : 'Untitled') + '\n\n' + text;
      if (Buffer.byteLength(display) > articleLimit) stop('large');
      return { status: ready, body: display };
    }),
    search: (request: z.infer<typeof queryKey>, signal?: AbortSignal) => safe(async () => {
      const q = queryKey.safeParse(request);
      if (!q.success) stop('invalid');
      const data = await checked(q.data.stamp, signal);
      if (q.data.project !== data.frame.key) stop('stale');
      const term = norm(q.data.query);
      if (!term) stop('invalid');
      const ids: string[] = [];
      for (const n of data.frame.nodes) {
        const text = await body(n.okf, signal);
        if (norm(articleText(marked.lexer(text))).includes(term)) ids.push(n.id);
      }
      await checked(q.data.stamp, signal);
      return { status: ready, ids };
    }),
  };
}
