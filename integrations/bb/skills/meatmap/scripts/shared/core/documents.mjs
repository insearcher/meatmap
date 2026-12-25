// Markdown project model. The caller supplies already decoded, repository-relative files.
import { createHash } from 'node:crypto';
import { check, fields, id, record, text, unique } from './fields.mjs';
import { projectView, topological } from './projection.mjs';
import { validMaterials } from './materials.mjs';
import { projectGoals } from './goals.mjs';
import { readingPaths } from './reading-paths.mjs';
export { project, projectView } from './projection.mjs';

export const hash = (value) => createHash('sha256').update(value, 'utf8').digest('hex');
const digest = (v) => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v);
const positive = (v) => Number.isSafeInteger(v) && v > 0;
const roles = new Set(['topic', 'report', 'synthesis', 'decision', 'idea', 'task', 'question', 'goal']);
const states = new Set(['active', 'pause', 'cancel', 'done', 'me', 'them', 'idea']);
const origins = new Set(['reconstructed', 'recorded', 'example']);

// Native JSON errors may contain private text. JSON.parse also silently accepts
// repeated keys. After grammar validation, compare decoded keys in each object.
export function parseUniqueJSON(raw) {
  let value;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new Error('Invalid header JSON');
  }
  if (!value || typeof value !== 'object') return value;
  const stack = [];
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] === '{') stack.push(new Set());
    else if (raw[i] === '}') stack.pop();
    else if (raw[i] === '"') {
      const start = i;
      while (raw[++i] !== '"') if (raw[i] === '\\') i++;
      const end = i + 1;
      while (raw[i + 1] === ' ' || raw[i + 1] === '\t') i++;
      if (raw[i + 1] === ':') {
        const key = JSON.parse(raw.slice(start, end));
        const seen = stack.at(-1);
        check(!seen.has(key), 'Duplicate JSON key');
        seen.add(key);
      }
    }
  }
  return value;
}

export function pack(head, body) {
  check(record(head) && text(body), 'Invalid document');
  const lines = ['---'];
  for (const [key, value] of Object.entries(head)) {
    check(/^[A-Za-z][A-Za-z0-9]*$/.test(key), 'Invalid field name');
    let encoded;
    try {
      encoded = JSON.stringify(value);
    } catch {
      throw new Error('Invalid header value');
    }
    check(encoded !== undefined, 'Invalid header value');
    lines.push(key + ': ' + encoded);
  }
  return [...lines, '---', body.trimEnd(), ''].join('\n');
}

export function unpack(md, keys) {
  check(text(md), 'Invalid Markdown');
  const clean = md.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  check(!/^(?:<{7}(?: |$)|={7}$|>{7}(?: |$))/m.test(clean), 'Unresolved merge conflict');
  const stop = clean.indexOf('\n---\n', 4);
  check(clean.startsWith('---\n') && stop > 4, 'Missing header');
  const h = Object.create(null);
  for (const line of clean.slice(4, stop).split('\n')) {
    const row = /^([A-Za-z][A-Za-z0-9]*): (.+)$/s.exec(line);
    check(row && !Object.hasOwn(h, row[1]), 'Duplicate or invalid field');
    h[row[1]] = parseUniqueJSON(row[2]);
  }
  if (keys) fields(h, keys);
  const body = clean.slice(stop + 5);
  const heading = /^# ([^\n]+)(?:\n|$)/.exec(body);
  check(heading && text(heading[1]), 'Missing title');
  const note = body.slice(heading[0].length).replace(/^\n+/, '').trimEnd();
  return { h, title: heading[1], body, note, md };
}

// Keep lab/1 pins stable. A new review or author changes the exact edition,
// whereas the claim depends on Markdown (including H1) and the set of inputs.
export function basis({ id, role, uses = [], materials, textKind, citations, openQuestions }, body) {
  return hash(
    JSON.stringify([
      'mm/basis-1',
      id,
      role,
      body.replace(/\r\n?/g, '\n').trimEnd(),
      uses.map((p) => p.id).sort(),
      // Preserve older hashes. Changing an original matters even when the
      // article is only a title. Renaming a button is an editorial change.
      ...(materials ? [materials.map(({ kind, ref }) => [kind, ref])] : []),
      // Reclassifying an original as a summary changes what a reviewer relied on.
      ...(textKind ? [textKind] : []),
      ...(citations ? [['citations', ...citations.map(c => [c.id, c.resource])]] : []),
      ...(openQuestions ? [['openQuestions', ...openQuestions.map(q => [q.id, q.question, q.reason])]] : []),
    ]),
  );
}

function checkLabels(labels) {
  for (const field of ['short', 'tiny']) {
    check(labels[field] === undefined || text(labels[field]), 'Invalid label');
  }
}

function checkAttribution({ citations, openQuestions }) {
  const line = s => text(s) && !/[\r\n]/.test(s);
  if (citations !== undefined) {
    check(Array.isArray(citations) && citations.length > 0, 'Invalid citations');
    const seen = new Set();
    for (const item of citations) {
      fields(item, ['id', 'resource', 'title']);
      check(line(item.resource) && (item.title === undefined || line(item.title)), 'Invalid citation');
      if (item.id === undefined) continue;
      check(text(item.id) && !/[\s\]]/.test(item.id) && !seen.has(item.id), 'Invalid or duplicate citation ID');
      seen.add(item.id);
    }
  }
  if (openQuestions !== undefined) {
    check(Array.isArray(openQuestions) && openQuestions.length > 0, 'Invalid open questions');
    for (const q of openQuestions) {
      fields(q, ['id', 'question', 'reason']);
      check(id(q.id) && line(q.question) && line(q.reason), 'Invalid open question');
    }
    check(unique(openQuestions.map(q => q.id)), 'Duplicate open question');
    check(unique(openQuestions.map(q => q.question)), 'Ambiguous open question');
  }
}

export function document(md) {
  const { h, title, body, note } = unpack(md, [
    'id',
    'role',
    'by',
    'step',
    'sources',
    'materials',
    'citations',
    'openQuestions',
    'links',
    'uses',
    'state',
    'origin',
    'textKind',
    'supersedes',
    'short',
    'tiny',
  ]);
  const { step = 1, sources = [], links = [], uses = [] } = h;
  check(h.materials === undefined || validMaterials(h.materials), 'Invalid document materials');
  checkAttribution(h);
  check(
    id(h.id) && text(h.by) && positive(step) && (text(note) || (note === '' && h.materials)),
    'Invalid document identity or body',
  );
  check(roles.has(h.role), 'Unknown role');
  check(h.state === undefined || states.has(h.state), 'Unknown work state');
  check(h.origin === undefined || origins.has(h.origin), 'Unknown origin');
  if (h.textKind !== undefined)
    check(text(note) && ['original', 'summary'].includes(h.textKind), 'Invalid text kind or missing text');
  if (h.supersedes !== undefined) {
    check(h.role === 'decision' && id(h.supersedes) && h.supersedes !== h.id, 'Invalid predecessor');
  }
  checkLabels(h);
  check(unique(sources) && sources.every(text), 'Invalid or duplicate source');
  check(Array.isArray(links) && Array.isArray(uses), 'Invalid links or dependencies');
  const seen = new Set();
  for (const link of links) {
    fields(link, ['from', 'rel', 'why', 'edition']);
    check(
      id(link.from) &&
        link.from !== h.id &&
        text(link.rel) &&
        text(link.why) &&
        (link.edition === undefined || digest(link.edition)),
      'Invalid link',
    );
    const key = JSON.stringify([link.from, link.rel, link.edition]);
    check(!seen.has(key), 'Duplicate link');
    seen.add(key);
  }
  for (const p of uses) {
    fields(p, ['id', 'edition', 'basis']);
    check(id(p.id) && p.id !== h.id && digest(p.edition) && digest(p.basis), 'Invalid dependency');
  }
  check(unique(uses.map((p) => p.id)), 'Duplicate dependency');
  return {
    ...h,
    step,
    sources: [...new Set([...(h.materials || []).map(m => m.ref), ...sources,
      ...(h.citations || []).map(c => c.resource)])],
    links,
    uses,
    title,
    note,
    body,
    md,
    revision: hash(md),
    basis: basis(h, body),
  };
}

export const pin = (doc) => ({ id: doc.id, edition: doc.revision, basis: doc.basis });

export function assess(docs, archive = []) {
  const by = new Map(docs.map((d) => [d.id, d]));
  check(by.size === docs.length, 'Duplicate document ID');
  const history = new Map([...archive, ...docs].map((d) => [d.revision, d]));
  // An archive can be partial. Check each available historical target, but
  // never compare a historical pin to today's edition as a substitute.
  for (const d of history.values()) {
    for (const link of d.links) {
      if (link.edition === undefined) continue;
      const old = history.get(link.edition);
      if (!old && by.get(d.id) !== d) continue;
      check(old && old.id === link.from && old.step <= d.step, 'Invalid context edition');
    }
    for (const p of d.uses) {
      const old = history.get(p.edition);
      if (!old) continue;
      check(old.id === p.id && old.basis === p.basis, 'Dependency digest mismatch');
      check(old.step <= d.step, 'Future edition');
    }
  }
  const pairs = [];
  for (const d of docs) {
    for (const link of d.links) {
      const source = by.get(link.from);
      check(source, 'Missing link target');
      check(source.step <= d.step, 'Future link');
    }
    if (d.supersedes) {
      const previous = by.get(d.supersedes);
      check(previous?.role === 'decision' && previous.step <= d.step, 'Invalid predecessor');
      pairs.push([previous.id, d.id]);
    }
    for (const p of d.uses) {
      const source = by.get(p.id);
      check(source, 'Missing dependency');
      check(source.step <= d.step, 'Future dependency');
      pairs.push([p.id, d.id]);
    }
  }
  const status = new Map();
  for (const key of topological([...by.keys()], pairs, 'Dependency or predecessor cycle')) {
    const { uses } = by.get(key);
    const missing = uses.some((p) => !history.has(p.edition));
    const blocked = uses.some((p) => status.get(p.id) !== 'current');
    const review = uses.some((p) => by.get(p.id).basis !== p.basis);
    status.set(key, missing ? 'missing' : blocked ? 'blocked' : review ? 'review' : 'current');
  }
  return status;
}

function readView(key, md, by, sorted) {
  const { h, title, note } = unpack(md, ['id', 'order', 'initial', 'labels', 'groups', 'startFolded', 'paths', 'goals']);
  const { groups = [], labels = {} } = h;
  check(id(key) && h.id === key, 'View ID mismatch');
  check(Array.isArray(groups) && record(labels), 'Invalid view');
  check(
    h.startFolded === undefined ||
      (key === 'main' && typeof h.startFolded === 'boolean' && (!h.startFolded || groups.length > 0)),
    'Only a grouped main view can start folded',
  );
  const overviews = new Set();
  for (const group of groups) {
    fields(group, ['id', 'members']);
    const overview = by.get(group.id);
    check(overview?.role === 'synthesis' && !overviews.has(group.id), 'Invalid overview');
    check(
      Array.isArray(group.members) && group.members.every((k) => by.get(k)?.step <= overview.step),
      'Unknown or future overview member',
    );
    overviews.add(group.id);
  }

  // A synthesis may be explicitly listed, or appear only when its group folds.
  const order = h.order === undefined ? [] : h.order;
  check(unique(order) && order.every((k) => by.has(k)), 'Unknown or duplicate view document');
  const members = new Set(order);
  if (key === 'main' || h.order === undefined) {
    for (const k of sorted) {
      if (!members.has(k) && !overviews.has(k)) {
        order.push(k);
        members.add(k);
      }
    }
  }
  check(order.length > 0, 'Empty view');
  for (const group of groups) {
    check(
      group.members.every((k) => members.has(k)),
      'Member outside view',
    );
  }
  const visible = new Set([...order, ...overviews]);
  const initial = h.initial === undefined ? order[0] : h.initial;
  check(visible.has(initial), 'Unknown initial document');
  for (const [k, entry] of Object.entries(labels)) {
    check(visible.has(k), 'Label outside view');
    fields(entry, ['short', 'tiny']);
    checkLabels(entry);
  }
  const edges = [];
  for (const k of visible) {
    const d = by.get(k);
    const short = labels[k]?.short ?? d.short ?? d.title;
    labels[k] = { short, tiny: labels[k]?.tiny ?? d.tiny ?? short };
    if (!groups.length) continue;
    for (const p of d.uses) {
      if (visible.has(p.id)) edges.push({ a: p.id, b: k, type: 'uses' });
    }
  }
  if (groups.length) projectView({ order: [...visible], groups }, edges);
  const view = { id: key, title, order, initial, labels, groups };
  if (h.paths !== undefined) {
    check(key === 'main', 'Reading paths require views/main.md');
    view.paths = readingPaths(h.paths, (member) => by.get(member)?.id);
  }
  if (h.goals !== undefined) {
    check(key === 'main', 'Goals require views/main.md');
    view.goals = projectGoals(h.goals, (member) => by.get(member)?.id, view.paths);
  }
  if (h.startFolded) view.startFolded = true;
  if (note) view.lead = note;
  return view;
}

function splitFiles(files) {
  check(files instanceof Map && files.has('project.md'), 'Expected project.md');
  const buckets = { docs: [], editions: [], events: [], views: [] };
  for (const [path, md] of files) {
    if (path === 'project.md') continue;
    check(typeof path === 'string', 'Invalid project path');
    const match = /^(docs|editions|events|views)\/([a-z0-9_-]+)\.md$/.exec(path);
    check(match, 'Invalid project path');
    const [, dir, key] = match;
    if (dir === 'events') check(/^[0-9]+$/.test(key) && positive(Number(key)), 'Invalid event number');
    else if (dir === 'editions') check(digest(key), 'Invalid edition name');
    else check(id(key), 'Invalid document or view name');
    buckets[dir].push([key, md]);
  }
  check(buckets.docs.length > 0, 'No project documents');
  for (const list of Object.values(buckets)) {
    list.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  }
  buckets.events.sort(([a], [b]) => Number(a) - Number(b));
  return buckets;
}

function readSteps(events, by, main, title, day) {
  // Without an event log, step can still order documents but cannot create frames.
  if (!events.length) return [{ focus: main.initial, label: title }];
  const steps = events.map(([key, md], i) => {
    const { h, title: longTitle } = unpack(md, ['step', 'focus', 'origin', 'date', 'title', 'src']);
    check(Number(key) === i + 1 && h.step === i + 1, 'Duplicate or missing event');
    check(h.origin === 'reconstructed' && by.get(h.focus)?.step <= h.step, 'Invalid origin or future focus');
    check(
      (h.title === undefined || text(h.title)) && (h.date === undefined || text(h.date)),
      'Invalid event',
    );
    if (h.src !== undefined) {
      check(text(h.src) && day && Object.hasOwn(day, h.src), 'Unknown event source');
    }
    return { focus: h.focus, label: h.title ?? longTitle, longTitle, src: h.src };
  });
  check(
    [...by.values()].every((d) => d.step <= steps.length),
    'Missing stage',
  );
  return steps;
}

export function parseProject(files) {
  const paths = splitFiles(files);
  const {
    h: cfg,
    title,
    note: scope,
  } = unpack(files.get('project.md'), ['schema', 'id', 'origin', 'day', 'recorded']);
  check(['meatmap/1', 'mm-lab/1'].includes(cfg.schema) && id(cfg.id), 'Invalid project schema or ID');
  check(cfg.origin === undefined || origins.has(cfg.origin), 'Unknown project origin');
  if (cfg.schema === 'mm-lab/1') check(cfg.origin === 'reconstructed', 'Invalid lab origin');
  if (cfg.day !== undefined) {
    check(record(cfg.day) && Object.values(cfg.day).every(text), 'Invalid source dictionary');
  }
  const docs = paths.docs.map(([key, md]) => {
    const d = document(md);
    check(d.id === key, 'Document ID mismatch');
    if (cfg.day || cfg.schema === 'mm-lab/1') {
      check(
        d.sources.every((s) => cfg.day && Object.hasOwn(cfg.day, s)),
        'Unknown source',
      );
    }
    return d;
  });
  const by = new Map(docs.map((d) => [d.id, d]));
  const archive = paths.editions.map(([key, md]) => {
    const d = document(md);
    check(d.revision === key, 'Wrong archived hash');
    return d;
  });
  const status = assess(docs, archive);
  // Input paths were sorted by ID. Stable sort preserves that order within a stage.
  const sorted = docs
    .slice()
    .sort((a, b) => a.step - b.step)
    .map((d) => d.id);
  if (!paths.views.some(([name]) => name === 'main')) {
    const root = sorted.find((id) => ['topic', 'goal'].includes(by.get(id).role));
    paths.views.unshift(['main', pack({ id: 'main', initial: root ?? sorted[0] }, '# ' + title)]);
  }
  const views = paths.views.map(([key, md]) => readView(key, md, by, sorted));
  const main = views.find((v) => v.id === 'main');
  const steps = readSteps(paths.events, by, main, title, cfg.day);
  const result = { key: cfg.id, title, by, status, steps, views, main, archive };
  if (scope) result.scope = scope;
  for (const key of ['day', 'origin', 'recorded']) {
    if (cfg[key] !== undefined) result[key] = cfg[key];
  }
  return result;
}

export function resolve(project, address) {
  check(typeof address === 'string', 'Invalid address');
  const match = /^([a-z][a-z0-9_-]{0,80})\/([a-z][a-z0-9_-]{0,80})@([0-9a-f]{12}|[0-9a-f]{64})$/.exec(
    address,
  );
  check(match && match[1] === project.key && id(match[2]), 'Different project or invalid reference');
  const [, , key, prefix] = match;
  const current = project.by.get(key);
  const matches = new Map();
  for (const doc of project.archive) {
    if (doc.id === key && doc.revision.startsWith(prefix)) matches.set(doc.revision, doc);
  }
  if (current?.revision.startsWith(prefix)) matches.set(current.revision, current);
  check(matches.size === 1, 'Unknown or ambiguous edition');
  const [doc] = matches.values();
  return { doc, current: current?.revision === doc.revision };
}
