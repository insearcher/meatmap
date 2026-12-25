import { routeAdvances } from './skills/meatmap/scripts/shared/core/direction.mjs';
import { projectGoals } from './skills/meatmap/scripts/shared/core/goals.mjs';
import { readingPaths } from './skills/meatmap/scripts/shared/core/reading-paths.mjs';
import { queryLimit } from './skills/meatmap/scripts/shared/core/document-search.mjs';
import { messageRef, validMaterials } from './skills/meatmap/scripts/shared/core/materials.mjs';

export const defaultFile = 'reports/meatmap.html';
const stem = '^reports/meatmap(?:-[a-z0-9][a-z0-9-]{0,47})?';
export const allowedFile = new RegExp(stem + '\\.(?:html|json)$');
export const allowedIndex = new RegExp(stem + '\\.json$');
export const articleLimit = 512 * 1024;
export { queryLimit };
export type Search = { project: string; frame: number; step: number; query: string };
// Use a checked index. Only the edition of each article in the selected
// frame, up to the visible step, may participate in a text search.
export function searchScope(model: unknown, { project, frame, step, query }: Search) {
  if (!object(model) || model.storage !== 'bb' || !Array.isArray(model.frames) ||
      !Number.isSafeInteger(frame) || !Number.isSafeInteger(step) || step < 1 ||
      typeof query !== 'string' || query.length > queryLimit || !query.trim()) return null;
  const part = model.frames[frame];
  if (!part || part.key !== project || step > part.steps.length) return null;
  return (part.nodes as { id: string; title: string; step: number; article: string }[])
    .filter((node) => node.step <= step);
}
export function articlePath(file: string, article: string) {
  if (!allowedIndex.test(file) || !digest(article)) throw Error('Invalid document reference');
  return file.slice(0, -5) + '.articles/' + article + '.md';
}
// A file of the same commit that a page links to. The index lists every path
// with its digest, so neither the map nor a caller can name another file.
export const fileLimit = 10 * 1024 * 1024;
export const pictureLimit = 2 * 1024 * 1024;
export type FileKey = { project: string; frame: number; path: string };
const cleanPath = (path: string) => path.length <= 1024 &&
  path.split('/').every((part) => /^(?!\.)[^\\/\0-\x1f\x7f]+$/.test(part));
export function filePath(file: string, path: string, sha: string) {
  if (!allowedIndex.test(file) || !digest(sha) || !cleanPath(path)) throw Error('Invalid file reference');
  return file.slice(0, -5) + '.files/' + sha + '/' + path.split('/').at(-1);
}
export function fileDigest(model: unknown, { project, frame, path }: FileKey): string | null {
  if (!object(model) || model.storage !== 'bb' || !Array.isArray(model.frames) || !Number.isSafeInteger(frame) ||
      typeof path !== 'string') return null;
  const { key, files } = model.frames[frame] ?? {};
  return key === project && object(files) && Object.hasOwn(files, path) ? files[path] as string : null;
}
const pictures: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif',
};
export const pictureType = (path: string) => pictures[path.split('.').at(-1)!.toLowerCase()];
export const sourceId = messageRef;
export const limit = 5 * 1024 * 1024;
export const channel = 'meatmap-updated';

export function request(value: unknown): { file: string; demo: boolean } | null {
  if (value == null) return { file: defaultFile, demo: false };
  if (typeof value !== 'object' || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  const keys = Object.keys(v);
  if (keys.length === 0) return { file: defaultFile, demo: false };
  if (keys.length !== 1) return null;
  if (keys[0] === 'demo' && v.demo === 'true') return { file: defaultFile, demo: true };
  return keys[0] === 'file' && typeof v.file === 'string' && allowedFile.test(v.file)
    ? { file: v.file, demo: false }
    : null;
}

type Row = Record<string, unknown>;
function object(v: unknown): v is Row {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}
function list(v: unknown, max: number): v is Row[] {
  return Array.isArray(v) && v.length <= max && v.every(object);
}
function texts(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((item) => typeof item === 'string');
}

// Only the coverage result crosses into the reader. A Git configuration,
// repository paths and arbitrary commit metadata have no place in a snapshot.
function validGit(value: unknown, ids: Set<unknown>): boolean {
  const only = (row: Row, fields: string[]) => Object.keys(row).every((key) => fields.includes(key));
  const oid = (s: unknown): s is string => typeof s === 'string' && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(s);
  if (
    !object(value) ||
    !only(value, ['checkedAt', 'repositories']) ||
    typeof value.checkedAt !== 'string' ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(value.checkedAt) ||
    !Number.isFinite(Date.parse(value.checkedAt)) ||
    new Date(value.checkedAt).toISOString().slice(0, 19) !== value.checkedAt.slice(0, 19) ||
    !list(value.repositories, 8) ||
    !value.repositories.length ||
    new Set(value.repositories.map((repo) => repo.name)).size !== value.repositories.length
  )
    return false;
  return value.repositories.every((repo) => {
    const { name, base, head, complete, reason, worktree, commits } = repo;
    if (
      !only(repo, ['name', 'base', 'head', 'complete', 'reason', 'worktree', 'commits']) ||
      typeof name !== 'string' ||
      !/^[\p{L}\p{N}][\p{L}\p{N}_.-]{0,63}$/u.test(name) ||
      !oid(base) ||
      !(head === null || oid(head)) ||
      typeof complete !== 'boolean' ||
      (complete
        ? !head || head.length !== base.length || reason !== null || !worktree
        : typeof reason !== 'string' || !reason.trim() || reason.length > 512) ||
      !list(commits, 200) ||
      new Set(commits.map((c) => c.sha)).size !== commits.length ||
      (commits.length > 0 && (!head || commits[0].sha !== head)) ||
      (complete && !commits.length && base !== head)
    )
      return false;
    if (worktree !== null) {
      const counts = ['staged', 'unstaged', 'untracked'];
      if (!object(worktree) || !only(worktree, counts)) return false;
      for (const key of counts) {
        const n = worktree[key];
        if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < 0) return false;
      }
    }
    return commits.every(
      (c) =>
        only(c, ['sha', 'nodes']) &&
        oid(c.sha) &&
        c.sha !== base &&
        c.sha.length === base.length &&
        texts(c.nodes) &&
        c.nodes.length <= ids.size &&
        new Set(c.nodes).size === c.nodes.length &&
        c.nodes.every((id) => ids.has(id)),
    );
  });
}
function validMap(m: unknown): m is { frames: Row[]; start: number } {
  if (
    !object(m) ||
    m.version !== 2 ||
    !list(m.frames, 31) ||
    !m.frames.length ||
    typeof m.start !== 'number' ||
    !Number.isSafeInteger(m.start) ||
    !m.frames[m.start] ||
    !texts(m.roles) ||
    m.stories ||
    m.alternative
  )
    return false;
  return m.frames.every((f, index, frames) => {
    if (
      f.version !== 1 ||
      f.format !== 'notes' ||
      !list(f.nodes, 1000) ||
      !f.nodes.length ||
      !list(f.edges, 10000) ||
      !list(f.groups, 1000) ||
      !f.groups.length ||
      !list(f.prompts, 15000) ||
      !list(f.missingRefs, 10000) ||
      !object(f.threads) ||
      typeof f.title !== 'string'
    )
      return false;
    const ids = new Set(f.nodes.map((n) => n.id)),
      groups = new Set(f.groups.map((g) => g.id));
    if (ids.size !== f.nodes.length || groups.size !== f.groups.length) return false;
    if (f.git !== undefined && (index !== frames.length - 1 || !validGit(f.git, ids))) return false;
    return (
      f.groups.every(
        (g) =>
          typeof g.id === 'string' &&
          ids.has(g.root) &&
          Array.isArray(g.focus) &&
          g.focus.length === 4 &&
          g.focus.every(Number.isFinite),
      ) &&
      f.nodes.every(
        (n) =>
          typeof n.id === 'string' &&
          typeof n.title === 'string' &&
          !!n.title &&
          typeof n.note === 'string' &&
          !!n.file &&
          typeof n.file === 'string' &&
          typeof n.by === 'string' &&
          groups.has(n.group) &&
          Number.isFinite(n.x) &&
          Number.isFinite(n.y) &&
          list(n.uses, 1000) &&
          texts(n.refs) &&
          texts(n.evidence) &&
          texts(n.blockedBy) &&
          Array.isArray(n.sources) &&
          n.sources.length === 0 &&
          ['active', 'done', 'me', 'them', 'pause', 'cancel', 'idea'].includes(n.state as string) &&
          ['task', 'goal', 'result', 'decision', 'question', 'idea'].includes(n.kind as string),
      ) &&
      f.edges.every(
        (e) => ids.has(e.from) && ids.has(e.to) && e.from !== e.to && typeof e.action === 'string',
      )
    );
  });
}

// A document reader uses a separate wire format. Do not relax the v2 notes
// checks to allow unrelated documents to pass as legacy snapshots.
const slug = (s: unknown): s is string =>
  typeof s === 'string' && /^[a-z][a-z0-9_-]{0,80}$/.test(s) && !Object.hasOwn(Object.prototype, s);
const digest = (s: unknown): s is string => typeof s === 'string' && /^[a-f0-9]{64}$/.test(s);
const positive = (v: unknown, max: number): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v > 0 && v <= max;
const point = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 1000000;
const unique = (items: unknown[]) => new Set(items).size === items.length;

function validDocumentFrame(f: Row, last: boolean, validArticle: (n: Row) => boolean) {
  if (
    !slug(f.key) ||
    typeof f.title !== 'string' ||
    typeof f.label !== 'string' ||
    !(f.sha === null ? last : typeof f.sha === 'string' && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(f.sha)) ||
    !list(f.nodes, 1000) ||
    !f.nodes.length ||
    !list(f.graph, 10000) ||
    !list(f.views, 32) ||
    !f.views.length ||
    !list(f.steps, 5000) ||
    !f.steps.length
  )
    return false;
  const { nodes, graph, steps, views } = f;
  if (f.startFolded !== undefined && (typeof f.startFolded !== 'boolean' ||
      (f.startFolded && !views.some((v) => v.id === 'main:fold' && Array.isArray(v.groups) && v.groups.length))))
    return false;
  if (f.files !== undefined && (!object(f.files) || Object.keys(f.files).length > 2000 ||
      !Object.entries(f.files).every(([path, sha]) => cleanPath(path) && digest(sha)))) return false;
  const ids = new Set(nodes.map((d) => d.id));
  const known = (member: unknown) => ids.has(member) ? member : undefined;
  if (f.paths !== undefined || f.goals !== undefined) {
    try {
      if (f.paths !== undefined) readingPaths(f.paths, known);
      if (f.goals !== undefined) projectGoals(f.goals, known, f.paths as Row[] | undefined);
    } catch {
      return false;
    }
  }
  const stage = new Map(nodes.map((d) => [d.id, d.step]));
  if (
    ids.size !== nodes.length ||
    !ids.has(f.initial) ||
    !unique(nodes.map((n) => n.no)) ||
    (f.git !== undefined && (!last || !validGit(f.git, ids))) ||
    !steps.every(
      (s, i) =>
        typeof s.label === 'string' &&
        (s.src === undefined || typeof s.src === 'string') &&
        ids.has(s.focus) &&
        Number(stage.get(s.focus)) <= i + 1,
    ) ||
    !unique(views.map((v) => v.id))
  )
    return false;
  if (
    !nodes.every(
      (d) =>
        slug(d.id) &&
        positive(d.no, nodes.length) &&
        positive(d.step, steps.length) &&
        ['title', 'short', 'tiny', 'by'].every((k) => typeof d[k] === 'string' && d[k] !== '') &&
        typeof d.kind === 'string' &&
        ['topic', 'report', 'synthesis', 'decision', 'idea', 'task', 'question', 'goal'].includes(d.kind) &&
        (d.origin === undefined || d.origin === 'recorded' || d.origin === 'reconstructed' || d.origin === 'example') &&
        (d.textKind === undefined || d.textKind === 'original' || d.textKind === 'summary') &&
        (d.state === undefined ||
          (typeof d.state === 'string' &&
            ['active', 'pause', 'cancel', 'done', 'me', 'them', 'idea'].includes(d.state))) &&
        typeof d.freshness === 'string' &&
        ['current', 'review', 'blocked', 'missing'].includes(d.freshness) &&
        digest(d.revision) &&
        digest(d.basis) &&
        validArticle(d) &&
        texts(d.sources) &&
        (d.materials === undefined ||
          (list(d.materials, 100) &&
            validMaterials(d.materials) &&
            d.materials.every((item, index) => item.ref === (d.sources as string[])[index]))) &&
        list(d.uses, 1000) &&
        unique(d.uses.map((u) => u.id)) &&
        d.uses.every(
          (u) =>
            ids.has(u.id) &&
            u.id !== d.id &&
            Number(stage.get(u.id)) <= Number(d.step) &&
            digest(u.edition) &&
            digest(u.basis),
        ),
    )
  )
    return false;
  if (
    !graph.every(
      (e) =>
        ids.has(e.a) &&
        ids.has(e.b) &&
        e.a !== e.b &&
        Number(stage.get(e.a)) <= Number(stage.get(e.b)) &&
        (e.type === 'refs' || e.type === 'uses') &&
        typeof e.rel === 'string' &&
        typeof e.txt === 'string' &&
        (e.edition === undefined ? e.type === 'refs' : digest(e.edition)),
    )
  )
    return false;
  return views.every((v, index) => {
    if (
      typeof v.id !== 'string' ||
      !v.id ||
      typeof v.title !== 'string' ||
      !list(v.ns, 1000) ||
      !v.ns.length ||
      !list(v.es, 10000) ||
      !list(v.groups, 1000) ||
      !Array.isArray(v.internal)
    )
      return false;
    const placed = new Map(v.ns.map((n) => [n.id, n]));
    if (
      placed.size !== v.ns.length ||
      !placed.has(v.initial) ||
      (!index && (v.id !== 'main' || placed.size !== ids.size || v.groups.length)) ||
      !v.ns.every(
        (n) =>
          ids.has(n.id) &&
          point(n.x) &&
          point(n.y) &&
          (n.short === undefined || typeof n.short === 'string') &&
          (n.tiny === undefined || typeof n.tiny === 'string'),
      )
    )
      return false;
    const reps = new Map(v.ns.map((n) => [n.id, n.id]));
    for (const g of v.groups) {
      if (!placed.has(g.id) || !texts(g.members) || g.members.length < 2) return false;
      for (const member of g.members) {
        if (!ids.has(member) || reps.has(member)) return false;
        reps.set(member, g.id);
      }
    }
    const seen = new Set<number>();
    const matches = (i: unknown, edge?: Row) => {
      if (typeof i !== 'number' || !Number.isSafeInteger(i) || !graph[i] || seen.has(i)) return false;
      seen.add(i);
      const a = reps.get(graph[i].a),
        b = reps.get(graph[i].b);
      if (!a || !b) return false;
      if (!edge) return a === b;
      return edge.undirected
        ? edge.a === b && edge.b === a && graph[i].type === 'refs'
        : edge.a === a && edge.b === b;
    };
    if (!v.internal.every((i) => matches(i))) return false;
    if (
      !v.es.every(
        (e) =>
          placed.has(e.a) &&
          placed.has(e.b) &&
          typeof e.pinned === 'boolean' &&
          (e.undirected === undefined || typeof e.undirected === 'boolean') &&
          Array.isArray(e.raw) &&
          e.raw.length > 0 &&
          e.raw.every((i) => matches(i, e)) &&
          e.pinned === e.raw.some((i) => graph[i].type === 'uses') &&
          (e.via === undefined ||
            (Array.isArray(e.via) &&
              e.via.length <= 2100 &&
              e.via.every((p) => Array.isArray(p) && p.length === 2 && p.every(point)))) &&
          routeAdvances(placed.get(e.a)?.x, placed.get(e.b)?.x, e.via),
      )
    )
      return false;
    return graph.every((e, i) => !reps.has(e.a) || !reps.has(e.b) || seen.has(i));
  });
}

function validDocuments(m: unknown, lazy = false) {
  if (
    !object(m) ||
    (lazy ? m.version !== 4 : m.version !== 3 && m.version !== 4) ||
    m.format !== 'documents' ||
    !list(m.frames, 31) ||
    !m.frames.length ||
    typeof m.start !== 'number' ||
    !Number.isSafeInteger(m.start) ||
    !m.frames[m.start]
  )
    return false;
  const table = m.articles;
  if (m.version === 4) {
    if (m.storage !== (lazy ? 'bb' : 'inline') || (lazy ? table !== undefined : !object(table))) return false;
  } else if (table !== undefined || m.storage !== undefined) return false;
  const used = new Set<string>();
  const editions = new Map<unknown, string>();
  const validArticle = (n: Row) => {
    const heading = '# ' + n.title + '\n';
    if (m.version === 3)
      return n.article === undefined && typeof n.body === 'string' && n.body.startsWith(heading);
    if (n.body !== undefined || !digest(n.article)) return false;
    if (editions.has(n.revision) && editions.get(n.revision) !== n.article) return false;
    editions.set(n.revision, n.article);
    used.add(n.article);
    if (lazy) return true;
    const text = object(table) && table[n.article];
    return typeof text === 'string' && text.startsWith(heading);
  };
  return (
    m.frames.every(
      (f, i, frames) =>
        f.key === frames[0].key && validDocumentFrame(f, i === frames.length - 1, validArticle),
    ) &&
    (!object(table) || used.size === Object.keys(table).length)
  );
}

// Only the index associated with this report can grant an article read.
// Neither the iframe nor the RPC caller gets to supply a filesystem path.
export type ArticleKey = { project: string; frame: number; id: string; revision: string; article: string };
export function articleTitle(model: unknown, key: ArticleKey): string | null {
  if (
    !object(model) ||
    model.version !== 4 ||
    model.storage !== 'bb' ||
    !Array.isArray(model.frames) ||
    !Number.isSafeInteger(key.frame) ||
    !digest(key.revision) ||
    !digest(key.article)
  )
    return null;
  const frame = model.frames[key.frame];
  if (!frame || frame.key !== key.project) return null;
  const node = frame.nodes.find((n: Row) => n.id === key.id);
  return node?.revision === key.revision && node.article === key.article ? node.title : null;
}

export function parseIndex(json: string) {
  const data: unknown = JSON.parse(json);
  if (!validDocuments(data, true)) throw Error('invalid Meat Map index');
  return data;
}

export function extractIndex(json: string) {
  return JSON.stringify(parseIndex(json)).replaceAll('<', '\\u003c');
}

// Never pass an HTML file received through the SDK to the iframe. Extract
// only its data block, parse it and inject fresh JSON into our bundled reader.
function graphData(html: string, generator: string): unknown {
  const tag = '<script type="application/json" id="graph-data">';
  const marker = html.indexOf(tag),
    end = html.indexOf('</script>', marker + tag.length);
  if (
    marker < 0 ||
    end < 0 ||
    !html.slice(0, marker).includes('<meta name="generator" content="' + generator + '">') ||
    html.indexOf(tag, marker + 1) !== -1
  )
    throw Error('not a Meat Map snapshot');
  return JSON.parse(html.slice(marker + tag.length, end));
}

// The public CLI emits exactly one document frame. Never import its scripts,
// an inline article cache, or a reference to a different project checkout.
export function standaloneMap(html: string, head: string) {
  const data = graphData(html, 'meat-map/standalone');
  if (!object(data) || data.version !== 3 || data.start !== 0 || !list(data.frames, 1) ||
      !validDocuments(data) || data.frames[0].sha !== null)
    throw Error('Expected one standalone document map');
  const frame = { ...data.frames[0], sha: head, label: 'Map at ' + head.slice(0, 8) };
  return { version: 3, format: 'documents', frames: [frame], start: 0 };
}

export function extract(html: string, hash?: (body: string) => string) {
  const data = graphData(html, 'session-map/2');
  if (!validMap(data) && !validDocuments(data)) throw Error('invalid Meat Map data');
  if (hash && object(data) && data.version === 4 && object(data.articles)) {
    for (const [digest, body] of Object.entries(data.articles))
      if (typeof body !== 'string' || hash(body) !== digest) throw Error('invalid article digest');
  }
  return JSON.stringify(data).replaceAll('<', '\\u003c');
}

export function sources(snapshot: string) {
  const out = new Set<string>();
  const model = JSON.parse(snapshot);
  const frames = model.frames as Row[];
  for (const frame of frames) {
    for (const n of frame.nodes as Row[]) {
      const evidence =
        model.version >= 3 ? (n.sources as string[]) : [...(n.evidence as string[]), n.checked, n.answer];
      for (const field of evidence) {
        if (typeof field === 'string' && sourceId.test(field)) out.add(field);
      }
      if (model.version >= 3 && list(n.materials, 100) && validMaterials(n.materials)) {
        for (const [i, item] of n.materials.entries()) {
          if (typeof item.ref === 'string' && item.ref === evidence[i]) out.add(item.ref);
        }
      }
    }
    if (model.version >= 3) {
      for (const s of frame.steps as Row[])
        if (typeof s.src === 'string' && sourceId.test(s.src)) out.add(s.src);
    } else if (object(frame.audit))
      for (const keys of [frame.audit.unseen, frame.audit.unlisted]) {
        if (texts(keys)) for (const k of keys) if (sourceId.test(k)) out.add(k);
      }
  }
  return out;
}
