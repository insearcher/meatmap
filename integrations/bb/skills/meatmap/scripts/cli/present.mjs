import { boundsFor, compile } from '../core/model.mjs';
import { flowFrames, flowsRight } from '../core/flow.mjs';
import { viewFlowsRight } from '../shared/core/direction.mjs';
import { readFileSync, writeFileSync, lstatSync, renameSync, unlinkSync, realpathSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { dirname, basename, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const template = () => fileURLToPath(new URL('../viewer.html', import.meta.url));
const distinct = (a) => [...new Set(a)];
function layout(g, placed) {
  const pos = new Map(),
    slots = new Map();
  for (const n of [...g.nodes].sort((a, b) => a.depth - b.depth)) {
    const row = slots.get(n.depth) || 0;
    slots.set(n.depth, row + 1);
    const [x, y] = placed?.[n.id] instanceof Array ? placed[n.id] : [n.depth, row * 1.13];
    pos.set(n.id, { x, y });
  }
  return pos;
}
function picture({ graph: g, sha, inbox }, prev, opt, idx) {
  const pos = layout(g, opt.placed || opt.compact);
  const title = opt.title || g.nodes.find((n) => n.kind === 'goal')?.title || 'Work map';
  const date = sha ? sha.slice(0, 8) : 'Local';
  const nodes = g.nodes.map(({ sources, content, ticket, ...n }) => {
    const ref = prev?.get(n.id);
    return {
      ...n,
      ...pos.get(n.id),
      group: 'graph',
      sources: [],
      evidence: sources,
      tag: n.by,
      root: n.kind === 'goal',
      compact: [pos.get(n.id).x, pos.get(n.id).y],
      delta: prev
        ? !ref
          ? 'added'
          : ref.revision !== n.revision
            ? 'edited'
            : ref.content !== content
              ? 'updated'
              : null
        : null,
    };
  });
  const edges = g.edges.map((e) => {
    const a = pos.get(e.from),
      b = pos.get(e.to);
    const context = e.type === 'refs',
      changed = !context && e.condition !== 'same';
    const ports = a.x === b.x ? (a.y < b.y ? 'bt' : 'tb') : a.x < b.x ? 'rl' : 'lr';
    const action = context ? 'Mentions' : changed ? 'Needs review' : 'Input';
    return {
      ...e,
      action,
      ports,
      tone: context ? 'cancel' : changed ? 'me' : 'active',
      context,
      dash: context,
    };
  });
  const all = boundsFor(nodes);
  const root = nodes.find((n) => n.root) || nodes[0];
  const frame = {
    version: 1,
    format: 'notes',
    title,
    date,
    sha,
    scope: 'Folder snapshot Markdown. Only recorded links are shown.',
    localNote: 'From file',
    groups: [
      {
        id: 'graph',
        root: root.id,
        tab: 'Project',
        title,
        at: [root.x, root.y],
        focus: all,
        icon: 'personal',
        hint: 'Back to start',
      },
    ],
    nodes,
    edges,
    threads: {},
    prompts: g.prompts,
    unlinked: g.unlinked,
    missingRefs: g.missingRefs,
    coverage: distinct(inbox).length,
    caption: opt.steps?.[idx],
  };
  compile(frame);
  return frame;
}
export function project(series, opt = {}) {
  if (!series.length) throw Error('at least one snapshot is required');
  let prev;
  let frames = series.map((snap, i) => {
    const frame = picture(snap, prev, opt, i);
    prev = new Map(snap.graph.nodes.map((n) => [n.id, n]));
    return frame;
  });
  if (!opt.authored && (!(opt.placed || opt.compact) || !frames.every(flowsRight))) {
    frames = flowFrames(frames);
  }
  const roles = distinct(
    frames.flatMap((f) =>
      f.nodes
        .filter((n) => n.state === 'me' || n.kind === 'decision' || n.needs)
        .map((n) => n.needs || 'You'),
    ),
  );
  if (roles.includes('You')) roles.unshift(...roles.splice(roles.indexOf('You'), 1));
  return {
    version: 2,
    frames,
    demo: !!opt.demo,
    label: opt.label,
    start: opt.start ?? frames.length - 1,
    roles,
  };
}

export const jsonForHtml = (data) => JSON.stringify(data).replaceAll('<', '\\u003c');

function checkViews(model) {
  for (const frame of model.frames) {
    if (!frame.views.length || !frame.views.every((view) => viewFlowsRight(view)))
      throw Error('Invalid left-to-right view');
  }
}

// Transport only. A revision identifies the original file (including its
// header). An article identifies the exact Markdown the reader displays.
// Build the table only from the selected frames, never from the archive.
export function packArticles(model, storage) {
  if (model.version !== 3 || model.format !== 'documents' || !['inline', 'bb'].includes(storage))
    throw Error('article storage requires a document project');
  checkViews(model);
  const articles = new Map();
  const revisions = new Map();
  const frames = model.frames.map((frame) => ({
    ...frame,
    nodes: frame.nodes.map(({ body, ...n }) => {
      const article = revisions.get(n.revision) ?? createHash('sha256').update(body).digest('hex');
      if (articles.has(article) && articles.get(article) !== body)
        throw Error('inconsistent document revision');
      revisions.set(n.revision, article);
      articles.set(article, body);
      return { ...n, article };
    }),
  }));
  const index = { version: 4, format: 'documents', storage, start: model.start, frames };
  if (storage === 'inline') index.articles = Object.fromEntries(articles);
  return { index, articles };
}

export function render(model, src = readFileSync(template(), 'utf8')) {
  const tag = '<script type="application/json" id="graph-data">';
  const start = src.indexOf(tag),
    end = src.indexOf('</script>', start);
  if (start < 0 || end < 0) throw Error('invalid viewer template');
  let data = model;
  if (model.format === 'documents') {
    if (model.version === 3 && model.frames.length > 1) data = packArticles(model, 'inline').index;
    else checkViews(model);
  }
  const html = src.slice(0, start + tag.length) + jsonForHtml(data) + src.slice(end);
  if (Buffer.byteLength(html) > 32 * 1024 * 1024)
    throw Error('map over 32 MiB. Reduce --history or split the folder');
  return html;
}

export function saveHtml(path, html) {
  const dest = resolve(realpathSync(dirname(path)), basename(path));
  if (!/\.html$/i.test(path) || dest === realpathSync(template()))
    throw Error('choose a separate .html output');
  const before = lstatSync(dest, { throwIfNoEntry: false });
  if (
    before &&
    (!before.isFile() ||
      before.nlink !== 1 ||
      before.size > 32 * 1024 * 1024 ||
      !readFileSync(dest, 'utf8').includes('<meta name="generator" content="session-map/2">'))
  )
    throw Error('will not overwrite an unrelated file or link');
  const temp = dest + '.tmp-' + randomUUID();
  try {
    writeFileSync(temp, html, { mode: 0o600, flag: 'wx' });
    renameSync(temp, dest);
  } catch (e) {
    try {
      unlinkSync(temp);
    } catch {}
    throw e;
  }
  return Buffer.byteLength(html);
}
