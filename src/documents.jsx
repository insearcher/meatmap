import { goalPaths, marksPath } from '../core/goals.mjs';
import { GoalBox, PathSteps } from './goals.jsx';
import { useRails, ArticleToggle, Rail } from './rails.jsx';
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Network, PanelRight, Workflow, Asterisk } from 'lucide-react';
import { marked } from 'marked';
import { sourceLink } from './links.js';
import { layoutView } from '../core/overview.mjs';
import { SemanticZoomSwitch, useDrawing, useVertical } from './direction.jsx';
import { cardSize } from '../core/card-data.mjs';
import { documentOutline, outlineTarget } from './map-outline.js';
import { LevelTrail, MapOutline, OutlineToggle } from './map-outline.jsx';
import { documentSearch } from '../core/document-search.mjs';
import { norm } from '../core/model.mjs';
import { DocumentSearch } from './document-search.jsx';
import { rememberLevel } from './group-view.js';
import { markPath } from '../core/highlight.mjs';
import { Wordmark } from './wordmark.jsx';
import { roles, relations, states, label, no, provenance, review } from './document-labels.js';
import { Icon } from './document-icon.jsx';
import { ArticleSheet, usePhone } from './mobile-sheet.jsx';
import { Canvas } from './canvas.jsx';
import { BranchCanvas } from './branch-canvas.jsx';
import { StoryCanvas } from './story-canvas.jsx';
import { StarCanvas } from './star-canvas.jsx';
import { branchOutline, branchTree } from './branches.js';
import { atStep, cardFor, foldedView } from './stage.js';
import { readArticle, ArticleLinks, Materials } from './article.jsx';
import { SourceContext, useSourceState } from './source-notes.jsx';
import { Share } from './share.jsx';
import { articleTarget, findSection, mapFragment, openingLink, parseMapLink, questionTopic, sectionLinks } from './map-link.js';

// A saved map with several snapshots stores each text once.
export const bodyOf = (model, n) => model.version === 4 ? model.articles?.[n.article] : n.body;

// What the reader takes from the page around it. A page of its own needs only
// the saved text. The BB tab in src/bb adds text on demand, its own
// side panel, file previews, snapshots of a project and Git coverage.
const ownPage = {
  useArticle(model, frame, n) {
    const body = bodyOf(model, n);
    return useMemo(() => readArticle(body, n), [body, n]);
  },
};

function History({ steps, step, time }) {
  const [filter, find] = useState(''),
    [limit, more] = useState(12);
  const items = useMemo(() => steps.map(({ label }, i) => ({ label, number: i + 1 })).reverse(), [steps]);
  const result = items.filter((v) =>
    (v.number + ' ' + v.label).toLowerCase().includes(filter.toLowerCase().trim()),
  );
  return (
    <>
      <p>
        These stages were reconstructed from project materials. Each stage shows the latest text of topics
        introduced by that point.
      </p>
      {items.length > 12 && (
        <input
          type="search"
          aria-label="Find stage"
          placeholder="Search stage titles"
          value={filter}
          onChange={(e) => {
            find(e.target.value);
            more(12);
          }}
        />
      )}
      {result.slice(0, limit).map(({ label, number }) => (
        <button
          key={number}
          data-stage={number}
          className="line"
          aria-pressed={number === step}
          onClick={() => time(number)}
        >
          <small>{String(number).padStart(2, '0')}</small>
          <span>{label}</span>
        </button>
      ))}
      {result.length > limit && (
        <button data-load="" onClick={() => more(limit + 12)}>
          Show more
        </button>
      )}
      {!result.length && <p>No matching stages.</p>}
    </>
  );
}

function Links({ n, by, view, graph, jump, available, frames, frame, changeFrame, direction }) {
  const members = view.groups.get(n.id) || [];
  const scope = new Set([n.id, ...members]);
  // Only an explicitly embedded, earlier snapshot can supply an old title or
  // article. A link never grants access to the project archive.
  const history = useMemo(() => {
    const index = new Map();
    for (let i = 0; i < frame; i++) {
      if (frames[i].key !== frames[frame].key) continue;
      for (const doc of frames[i].nodes) index.set(doc.id + '@' + doc.revision, { doc, frame: i });
    }
    return index;
  }, [frames, frame]);
  function source(id, edition) {
    const current = by.get(id);
    if (!edition || current?.revision === edition) return { doc: current, frame };
    return history.get(id + '@' + edition);
  }
  // Use the original records even if a wire is reversed for layout, hidden
  // inside the group or merged with several other relationships.
  const links = graph.filter(
    (e) => (direction === 'incoming' ? e.b === n.id : direction === 'outgoing' ? e.a === n.id
      : scope.has(e.a) || scope.has(e.b)) && !(e.type === 'uses' && e.b === n.id),
  );
  const bases = direction === 'outgoing' ? [] : n.uses.filter((u) => !by.has(u.id) || available(u.id));
  function open(id, hint, edition) {
    const target = source(id, edition);
    if (!target?.doc)
      return (
        <p key={id} data-unavailable={id}>
          <strong>Cited edition unavailable in this snapshot</strong>
          <br />
          {hint}
          {by.has(id) && (
            <button type="button" className="line" data-current={id} onClick={() => jump(id)}>
              Open current version of {id}
            </button>
          )}
        </p>
      );
    const d = target.doc;
    const older = target.frame !== frame;
    return (
      <button
        key={id}
        type="button"
        className="line"
        data-target={id}
        data-edition={d.revision}
        onClick={() => older ? changeFrame({ frame: target.frame, focus: id, read: true }) : jump(id)}
      >
        <small>{no(d)}</small>
        <span>
          <strong>{d.title}</strong>
          {older && <span className="edition">Earlier snapshot · {d.revision.slice(0, 12)}</span>}
          {hint}
        </span>
      </button>
    );
  }
  return (
    <>
      {!!members.length && <p>In this overview</p>}
      {members.map((id) => open(id, label(roles, by.get(id).kind)))}
      {!!bases.length && <p>Pinned inputs</p>}
      {bases.map((u) => {
        const doc = by.get(u.id);
        const status = !doc
          ? 'Document unavailable'
          : doc.basis !== u.basis
            ? 'Content changed'
            : review(doc) || (doc.revision !== u.edition ? 'New edition, same basis' : 'Same edition');
        const details = (
          <span className="edition">
            {status} · {u.id}@{u.edition.slice(0, 12)}
          </span>
        );
        return by.has(u.id) ? (
          open(u.id, details, u.edition)
        ) : (
          <p key={u.id}>
            {u.id} · missing
            <br />
            {details}
          </p>
        );
      })}
      {!!links.length && <p>Document links</p>}
      {links.map((e, i) => {
        const from = source(e.a, e.edition)?.doc,
          to = by.get(e.b);
        const outgoing = e.a === n.id || (e.b !== n.id && scope.has(e.a));
        const older = e.edition && by.get(e.a)?.revision !== e.edition;
        const reference = older ? e.a + '@' + e.edition.slice(0, 12) : '';
        return (
          <div key={i} data-relation={e.rel}>
            {open(
              outgoing ? e.b : e.a,
              <>
                {from ? from.short || from.title : reference}
                {older && from && ' (' + reference + ')'}
                {' → '}{to.short || to.title}
                <br />
                {label(relations, e.rel)}
                {e.txt && e.txt !== label(relations, e.rel) && ' · ' + e.txt}
                {outgoing && older && (
                  <span className="edition">
                    {from ? 'Refers to an earlier edition of ' + e.a : 'Cited edition unavailable in this snapshot'}
                  </span>
                )}
              </>,
              outgoing ? undefined : e.edition,
            )}
          </div>
        );
      })}
      {!links.length && !bases.length && !members.length && <p>No related topics at this stage.</p>}
    </>
  );
}

// A projected edge can join several different pairs of original documents.
// Read each link in its recorded direction, including neutral return paths.
function Connection({ wire, graph, by, view }) {
  const [limit, more] = useState(12);
  const captions = new Map(view.ns.map((n) => [n.id, n.short]));
  function caption(id, edition) {
    const n = by.get(id);
    if (edition && edition !== n.revision) return id + '@' + edition.slice(0, 12);
    return captions.get(id) || n.short || n.title;
  }
  const links = wire.raw.map((i) => graph[i]);
  return (
    <>
      {links.slice(0, limit).map((link, i) => (
        <div className="connection" data-relation={link.rel} key={i}>
          <strong>{caption(link.a, link.edition)} → {caption(link.b)}</strong>
          {link.type === 'uses' ? (
            <small>Pinned input · {link.a}@{link.edition.slice(0, 12)}</small>
          ) : (
            <>
              <span>{link.txt}</span>
              <small>{label(relations, link.rel)}</small>
            </>
          )}
        </div>
      ))}
      {links.every((link) => link.type === 'uses') && <p>No reason was recorded for this connection.</p>}
      {links.length > limit && <button onClick={() => more(limit + 12)}>Show more connections</button>}
    </>
  );
}

const names = {
  menu: 'Map',
  share: 'Share a link',
  unavailable: 'Link unavailable',
  paths: 'Highlight a question',
  history: 'Reconstructed stages',
  snapshots: 'Git snapshots',
  contents: 'Contents',
  all: 'Find a topic',
  links: 'Links',
  incoming: 'Incoming links',
  outgoing: 'Outgoing links',
  connection: 'Connection',
  sources: 'Sources',
};

function expandGroups(slice, groups, initial) {
  if (!groups.length) return slice.views[0];
  // Always reproject the original links. A partial fold can create a cycle
  // even when both endpoint views are valid.
  const order = slice.docs.map((d) => d.id);
  const next = layoutView({ id: 'expanded', order, groups, initial }, slice.graph, cardSize);
  return {
    ...next,
    ids: new Set(next.ns.map((n) => n.id)),
    groups: new Map(groups.map((g) => [g.id, g.members])),
  };
}

export function DocumentReader({ model, frame = 0, focus, read, changeFrame, host = ownPage, shareLinks = false }) {
  const { frames } = model;
  const map = frames[frame];
  const vertical = useVertical();
  const [drawing, setDrawing] = useDrawing(), stories = drawing !== 'tree';
  // The host shows articles in its own panel or as files. Otherwise they open
  // beside the map, or over it on a phone.
  const filePreview = !!host.preview;
  const projectPanel = !!host.panel;
  const outside = filePreview || projectPanel;
  const compact = usePhone();
  const phone = compact && !outside;
  const {left:listOpen, right:articleOpen, last:lastSide, setSide} = useRails(!!read && !phone && !outside);
  const [route, navigate] = useState(null);
  const [pathHistory, setPathHistory] = useState([]);
  const pathPicker = useRef(null);
  const [goalsOpen, setGoalsOpen] = useState(false);
  const readCamera = useRef(null);
  const [trail, setTrail] = useState(null);
  const [past, setPast] = useState(null);
  const step = past && past <= map.steps.length ? past : map.steps.length;
  const stage = (i) => setPast(i === map.steps.length ? null : i);
  const [panel, setPanel] = useState('');
  const [connection, setConnection] = useState(null);
  const dialogTrigger = useRef(null);
  const [partial, savePartial] = useState(null);
  const [foldError, setFoldError] = useState(false);
  const desktop = !phone;
  const bottomReader = phone && !articleOpen;
  const [sheet, setSheet] = useState(phone && read ? 'full' : 'closed');
  const sheetPlace = useRef(null);
  const [destination, setDestination] = useState(read && !outside ? {} : null);
  const [incoming, setIncoming] = useState(() =>
    shareLinks ? openingLink(map, window.location.hash) : null);
  const root = useRef(null),
    main = useRef(null),
    header = useRef(null),
    button = useRef(null);
  const panelRef = useRef(null),
    graph = useRef(null);
  const by = useMemo(() => new Map(map.nodes.map((d) => [d.id, d])), [map]);
  const slice = useMemo(() => {
    const slice = atStep(map, by, step), branches = branchTree(slice);
    // A map with a contents page is always open. Its topics are rows of the
    // same map, so it needs no folded view.
    return branches ? { ...slice, branches, views: [branches.view] } : slice;
  }, [map, by, step]);
  const branches = slice.branches;
  const tree = useMemo(() => branches ? branchOutline(branches, slice.docs) : documentOutline(slice, vertical),
    [slice, vertical]);
  // The reader owns the initial detail level, including for snapshots that
  // carry the old startFolded hint. A map with topics opens on them, also
  // before a link finds its topic. A question needs the full map, because its
  // articles can belong to several topics. So does an article that a topic hides.
  const grouped = foldedView(slice.views);
  const start = Math.max(0, grouped);
  const [{ mode, semantic }, setMode] = useState({
    mode: (incoming && parseMapLink(incoming.hash)?.question) ||
      (focus != null && !slice.views[start].ids.has(focus)) ? 0 : start,
    semantic: false,
  });
  // A linked card in the full map can be a few pixels tall. Show it up close.
  const [linked, setLinked] = useState(false);
  const [picked, choose] = useState(() => cardFor(slice.views[mode], focus ?? map.initial));
  const search = useMemo(() => ({
    ...documentSearch(model, slice, marked.lexer),
    role: (doc) => label(roles, doc.kind),
    lazy: host.lazy,
    searchIds: host.searchIds,
    scope: { project: map.key, frame, step },
  }), [model, slice, host, map.key, frame, step]);
  // Keep only IDs in the route. An update or an earlier stage must never
  // redisplay a document retained by a previous snapshot's camera.
  const places = useMemo(() => new Map(), [slice]);
  // The highlight is independent of the outline and camera. Keep only IDs,
  // and resolve labels and membership against the current filtered slice.
  // Goals describe the present, so an earlier stage leaves them out.
  const goals = step === map.steps.length ? map.goals : undefined;
  const paths = useMemo(() => [...slice.paths, ...goalPaths(goals)], [slice.paths, goals]);
  const readingPath = paths.find(p => p.id === pathHistory.at(-1));
  const goal = slice.paths.includes(readingPath) ? undefined : readingPath;
  const question = goal ? undefined : readingPath;
  useLayoutEffect(() => {
    // Drop removed questions on a live update, including old Back targets.
    setPathHistory(ids => {
      if (!ids.length) return ids;
      const available = new Set(paths.map(p => p.id));
      if (!available.has(ids.at(-1))) return [];
      return ids.every(id => available.has(id)) ? ids : ids.filter(id => available.has(id));
    });
  }, [paths]);
  const navigation = useMemo(() => {
    const target = route && outlineTarget(tree, route.key);
    if (!target) return null;
    return { ...target, action: route.action, pose: places === route.places ? route.pose : null,
      document: target.view.ids.has(route.document) ? route.document : target.document };
  }, [route, tree, places]);
  const base = slice.views[mode] || slice.views[0];
  const setPartial = (view) => savePartial(view && { base, view });
  const view = useMemo(() => {
    if (navigation) return navigation.view;
    if (!partial) return base;
    if (partial.base === base) return partial.view;
    // A live edit may move or remove topics. Keep open groups by ID while
    // deriving all members, edges, titles and positions from the new index.
    if (partial.base.id !== base.id || !base.groups.size) return base;
    const groups = [...base.groups]
      .filter(([id]) => !partial.base.groups.has(id) || partial.view.groups.has(id))
      .map(([id, members]) => ({ id, members }));
    try {
      const expanded = expandGroups(slice, groups, base.initial);
      return partial.view.zoomBase ? { ...expanded, zoomBase: base } : expanded;
    } catch { return base; }
  }, [partial, base, slice, navigation]);
  // Resolve each selection only against this snapshot. No article text or
  // older selection survives a change of live index or of reading stage.
  const recap = useMemo(() => host.panel?.index(model, frame, slice), [host, model, frame, slice]);
  const stack = trail?.slice === slice ? trail.stack : [];
  const row = recap && recap.versions.get(stack.at(-1));
  const activeTrail = useMemo(() => row && recap.trace(row), [recap, row]);
  // A goal stays lit while its articles open one after another in the panel.
  const highlight = useMemo(() => markPath(goal || activeTrail || readingPath, view, slice.graph),
    [goal, activeTrail, readingPath, view, slice.graph]);
  // A story already lights the path of the opened article. Only a goal or a
  // question changes what is lit there.
  const storyLight = useMemo(() => stories && activeTrail && !goal ? markPath(readingPath, view, slice.graph) : highlight,
    [stories, activeTrail, goal, readingPath, highlight, view, slice.graph]);
  const trailCamera = useMemo(() => {
    if (!row || goal || !highlight?.marked.size) return null;
    return { view, document: highlight.endpoints.get(row.doc.id), ids: new Set(highlight.marked.keys()), action: 'trail' };
  }, [row, goal, highlight, view]);
  const n = by.get(view.ids.has(picked) ? picked : view.ns[0].id);
  const currentRow = branches ? (navigation?.key === '' && navigation.document === n.id ? '' : n.id)
    : navigation?.view === view && navigation.document === n.id
    ? navigation.key : view.groups.has(n.id) ? 'group:' + n.id : n.id;
  const stepsInTopic = branches ? tree.entries.get(n.id)?.items?.map((item) => item.id)
    : !view.groups.has(n.id) ? slice.views[grouped]?.groups.get(n.id) : null;
  // Text on demand waits for an explicit click.
  const [opened, open] = useState(!host.lazy || !!read);
  const { content, outline, pending } = host.useArticle(model, frame, n, opened && !outside);
  const sourceState = useSourceState(n);
  const latest = step === map.steps.length;
  const git = useMemo(() => (latest && host.git ? host.git.summarize(map.git, by) : null), [host, map, by, latest]);
  const last = frame === frames.length - 1;
  const sources = [...slice.sources.get(n.id)];
  const openCounter = React.useCallback((id, key, trigger) => {
    dialogTrigger.current = trigger;
    choose(id);
    setPanel(key);
  }, []);
  function close(focus) {
    setPanel('');
    const trigger = connection?.trigger ?? dialogTrigger.current;
    dialogTrigger.current = null;
    setConnection(null);
    if (focus) (trigger?.isConnected ? trigger : button.current)?.focus({ preventScroll: true });
  }
  function page(name) {
    setPanel(name);
  }
  const changeSheet = React.useCallback((next) => {
    setSheet(next);
    if (next !== 'closed') return;
    setDestination(null);
    if (host.lazy) open(false);
    root.current.inert = false;
    graph.current?.focus({ preventScroll: true });
  }, [host]);
  useLayoutEffect(() => {
    if (!phone) {
      // Keep the current article visible when rotating out of the phone layout.
      if (sheet !== 'closed') setSide('right', true);
      setSheet('closed');
    } else if (articleOpen) {
      setSide('right', false);
      setSheet('peek');
    }
    root.current.scrollTop = 0;
  }, [phone]);
  useLayoutEffect(() => {
    if (bottomReader || !main.current) return;
    const saved = sheet === 'full' && sheetPlace.current?.doc === n ? sheetPlace.current : null;
    main.current.scrollTop = saved?.top ?? 0;
    if (saved?.target) setDestination(saved.target);
  }, [bottomReader, n.id, n.revision]);
  function home() {
    close(false);
    if (phone) return changeSheet('closed');
    if (host.lazy && !articleOpen) open(false);
    setDestination(null);
    graph.current?.focus({ preventScroll: true });
  }
  function toggle(side, on) {
    setSheet('closed');
    if (side === 'right' && on && !outside) open(true);
    setSide(side, on);
  }
  function dismiss(side) {
    setSide(side, false);
    const target = side === 'left' ? '.outlineToggle' : '.articleToggle';
    header.current?.querySelector(target)?.focus({ preventScroll: true });
  }
  useEffect(() => {
    if (!lastSide || panel || sheet !== 'closed') return;
    function handle(e) {
      if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing) return;
      const side = e.target?.closest?.('#mm-right') ? 'right' : lastSide;
      e.preventDefault();
      dismiss(side);
    }
    window.addEventListener('keydown', handle);
    return () => window.removeEventListener('keydown', handle);
  }, [lastSide, panel, sheet]);
  function visit(key, action, saved, query) {
    const target = outlineTarget(tree, key);
    if (!target) return;
    if (action !== 'zoom' && action !== 'read' && key && !key.startsWith('group:')) setTrail(null);
    if (navigation || mode === grouped) {
      rememberLevel(places, navigation?.path || [], target.path, {
        key: navigation?.key || '', document: n.id, pose: readCamera.current?.(),
      });
    }
    let document = saved?.document;
    if (!target.view.ids.has(document)) document = target.document;
    if (action === 'zoom' && !saved)
      document = target.view.boundary?.lines.find((l) => l.a === target.view.boundary.input.id)?.b || document;
    resetView(target.mode, semantic);
    choose(document);
    navigate({ key, document, action, pose: saved?.pose, places });
    if (action === 'zoom') {
      if (host.lazy) open(false);
      return { id: document, view: target.view };
    }
    if (action === 'read') {
      if (projectPanel) showArticle(document, query, true);
      else if (filePreview) preview(document);
      else seek(undefined, query);
    } else home();
    if (compact && listOpen && (action !== 'read' || (filePreview && !projectPanel))) dismiss('left');
  }
  const locate = (key) => visit(key, 'fit');
  // Use the leaf, not the group cover. This keeps the original path, camera
  // bookmarks and the exact document on return from its article.
  const readResult = (id, query) => visit(id, 'read', null, query);
  function returnTo(key) {
    const saved = places.get(key)?.here;
    visit(saved?.key ?? key, 'return', saved);
  }
  function seek(section, query, anchor) {
    close(false);
    open(true);
    if (bottomReader) {
      if (listOpen) setSide('left', false);
      setSheet('full');
    } else setSide('right', true);
    setDestination({ section, query, anchor });
  }
  useLayoutEffect(() => {
    // Text read on demand has no headings to scroll to yet.
    if (!destination || pending) return;
    const { query, anchor } = destination;
    const section = destination.section ?? (anchor && findSection(outline, anchor)?.i);
    const article = main.current.firstElementChild;
    article.querySelector('[data-match]')?.removeAttribute('data-match');
    // Locate the first displayed block, including text split by Markdown
    // emphasis. Keep the unmodified article for copying and source checks.
    const term = norm(query);
    const match = term && [...article.querySelectorAll('p,li,td,th,h2,h3,h4,h5,h6,pre')]
      .find(el => norm(el.textContent).includes(term));
    if (match) match.setAttribute('data-match', '');
    const to = match || (section == null ? article : article.querySelector('[data-section="' + section + '"]'));
    setDestination(null);
    if (!to) return;
    const area = main.current;
    area.scrollTop = to === article ? 0 : area.scrollTop + to.getBoundingClientRect().top -
      area.getBoundingClientRect().top - (match ? area.clientHeight * 0.22 : 16);
    if (bottomReader) sheetPlace.current = { doc: n, top: area.scrollTop, target: destination };
    article.focus({ preventScroll: true });
  }, [destination, pending]);
  function rememberScroll(event) {
    const top = event.currentTarget.scrollTop;
    if (sheetPlace.current?.top !== top) sheetPlace.current = { doc: n, top };
  }
  function preview(id, index = frame) {
    const node = frames[index].nodes.find((d) => d.id === id);
    if (!node) return;
    close(false);
    host.preview(frames, index, node);
  }
  // Open the topic that holds the article. In the full map stay there.
  function reveal(id) {
    if (branches) return visit(id, 'reading', { document: id });
    if (grouped > 0 && view !== slice.views[0])
      return visit(tree.entries.get(id).parents.at(-1) ?? id, 'reading', { document: id });
    if (!view.ids.has(id)) resetView(0);
    choose(id);
    setLinked(true);
  }
  function jump(id) {
    if (!slice.available(id)) return;
    if (projectPanel) return showArticle(id);
    if (!view.ids.has(id)) resetView(0);
    choose(id);
    if (filePreview) return preview(id);
    seek();
  }
  function showArticle(id, query, navigating = false) {
    const target = recap.current.get(id);
    if (target) readTrail([target.key], query, navigating);
  }
  function readTrail(keys, query, navigating, section) {
    const next = recap.versions.get(keys.at(-1));
    if (!navigating && next && slice.available(next.doc.id)) {
      const id = next.doc.id;
      const cover = [...view.groups].find(([, members]) => members.includes(id));
      if (view.ids.has(id) || cover) choose(cover?.[0] || id);
      else reveal(id);
    }
    close(false);
    if (!goal) setPathHistory([]);
    setSide('right', true);
    setTrail(keys.length ? { slice, stack: keys, query, section } : null);
  }
  function resetView(k, semantic = false) {
    navigate(null);
    setLinked(false);
    setMode({ mode: k, semantic });
    setPartial(null);
    setFoldError(false);
  }
  const canReveal = latest && grouped > 0 && (mode === grouped || !!navigation?.path.length);
  const autoZoom = canReveal && semantic;
  const canSwitch = grouped > 0 && (mode === 0 || mode === grouped || navigation);
  const showOverview = mode === 0 || !!partial || !!navigation?.path.length;
  function revealedView(id) {
    const groups = [...view.groups].filter(([key]) => key !== id).map(([id, members]) => ({ id, members }));
    try {
      return expandGroups(slice, groups, id);
    } catch {
      setFoldError(true);
      return null;
    }
  }
  function openTopic(id) {
    if ((navigation || (mode === grouped && (tree.nested || !semantic))) && view.groups.has(id)) {
      const key = 'group:' + id;
      const saved = places.get(key)?.resume;
      return visit(saved?.key ?? key, 'fit', saved);
    }
    if (!outside && navigation?.action === 'fit' && view.boundary && !view.groups.has(id) && view.ids.has(id)) {
      visit(navigation.key, 'reading', { document: id });
      if (bottomReader) {
        if (listOpen) setSide('left', false);
        setSheet('peek');
      } else seek();
      return;
    }
    if (bottomReader && !view.groups.has(id) && slice.available(id)) {
      if (listOpen) setSide('left', false);
      close(false);
      choose(id);
      open(true);
      setSheet('peek');
      return;
    }
    if (!canReveal || !view.groups.has(id)) return jump(id);
    const next = revealedView(id);
    if (!next) return;
    if (!next.groups.size) resetView(0);
    else {
      setPartial(next);
      setFoldError(false);
    }
    choose(id);
    home();
  }
  function zoomTopic(id, direction, zoomHeight) {
    if (tree.nested || navigation) {
      if (direction > 0) {
        if (view.groups.has(id)) return visit('group:' + id, 'zoom');
      } else if (navigation?.path.length) {
        const path = navigation.path;
        return visit(path.at(-2) || '', 'zoom', { document: path.at(-1).slice(6) });
      }
      return;
    }
    // Retain only the last manually chosen view. Zooming out restores that
    // exact projection, including any groups the reader opened by hand.
    let next;
    if (direction > 0) {
      if (!view.groups.has(id)) return;
      const expanded = revealedView(id);
      if (!expanded) return;
      next = { ...expanded, zoomBase: view.zoomBase || view, zoomHeight };
      const members = new Set(view.groups.get(id));
      const entry = next.ns.reduce(
        (first, node) => members.has(node.id) && (!first || node.x < first.x) ? node : first,
        null,
      );
      if (!entry) return;
      id = entry.id;
    } else {
      next = view.zoomBase;
      if (!next) return;
      id ??= n.id;
      if (!next.ids.has(id)) id = [...next.groups].find(([, members]) => members.includes(id))?.[0];
    }
    setPartial(next === slice.views[mode] ? null : next);
    setFoldError(false);
    choose(id ?? next.initial);
    if (host.lazy) open(false);
    return { view: next, id };
  }
  function time(i) {
    setPathHistory([]);
    stage(i);
    choose(map.steps[i - 1].focus);
    resetView(0);
    home();
  }
  function switchView(k, semantic = false) {
    const next = slice.views[k];
    if (k === grouped && navigation?.path.length && !semantic) {
      if (places.get('')?.here) return returnTo('');
      const focus = navigation.path[0].slice(6);
      return visit('', 'reading', { document: focus });
    }
    const named = 'group:' + next.id;
    if (k > 0 && tree.entries.get(named)?.mode === k) return locate(named);
    if (!next.ids.has(n.id)) choose(cardFor(next, n.id));
    resetView(k, semantic);
    home();
  }
  const togglePath = (id) => setPathHistory(ids => ids.at(-1) === id ? [] : [...ids.slice(-39), id]);
  function readPath(id) {
    setTrail(null);
    // Leave the selected article and any outstanding request intact.
    togglePath(id);
    close(true);
  }
  function pickGoal(id) {
    togglePath(id);
    // The marks open as a list. Keep it in sight until the reader picks one.
    if (compact && id !== marksPath) setGoalsOpen(false);
  }
  // Open the article inside its topic, so the map around it stays readable.
  function readGoal(id) {
    setGoalsOpen(false);
    if (outside) return readOutside(id);
    setIncoming({ hash: mapFragment('article', id), step: true, close: true });
  }
  function readOutside(id) {
    reveal(id);
    if (projectPanel) showArticle(id, undefined, true);
    else preview(id);
  }
  function showMark(id) {
    // Beside an open article the window would cover the card it leads to.
    if (compact || root.current.clientWidth < 1400) setGoalsOpen(false);
    if (outside) {
      setPathHistory(ids => ids.at(-1) === marksPath ? ids : [...ids.slice(-39), marksPath]);
      // A narrow tab has no room for the text beside the map. Only move the map.
      return compact ? reveal(id) : readOutside(id);
    }
    setIncoming({ hash: mapFragment('article', id, marksPath), step: true, close: true });
  }
  function leavePath(clear) {
    setPathHistory(ids => clear ? [] : ids.slice(0, -1));
    pathPicker.current?.focus({ preventScroll: true });
  }
  function snapshot(i) {
    if (i === frame) home();
    else changeFrame({ frame: i, focus: frames[i].nodes.some((d) => d.id === n.id) ? n.id : null });
  }

  // Restore explicit links only. Moving the camera or selecting another card
  // should not add entries to browser history or change an embedded host.
  useEffect(() => {
    if (!shareLinks) return;
    const changed = () => setIncoming(openingLink(map, window.location.hash) ?? { hash: '' });
    window.addEventListener('hashchange', changed);
    return () => window.removeEventListener('hashchange', changed);
  }, [shareLinks, map]);
  function openLink(hash) {
    if (window.location.hash === hash) setIncoming({ hash });
    else window.location.hash = hash;
  }
  // Only an article of this map and stage or a file that the host lists can be
  // a target. The text cannot name a snapshot or another project.
  function linkedArticle(href) {
    const file = host.file?.(map, frame, href);
    if (file) return file;
    const target = articleTarget(href, slice.available);
    if (!target) return null;
    const { key, question, section } = target;
    // Keep the highlighted question while the reader stays on its path.
    const shared = (id) => readingPath?.members.includes(id) ? readingPath.id : undefined;
    const address = (heading) => mapFragment('article', key, question ?? shared(key), heading);
    function open() {
      if (projectPanel) return readTrail([...stack.slice(-39), recap.current.get(key).key], null, false, section);
      const doc = by.get(key);
      const body = section && bodyOf(model, doc);
      const heading = body && findSection(readArticle(body, doc).outline, section);
      const hash = address(heading?.key);
      // Without the text the heading can only be found after the article loads.
      if (!shareLinks) return setIncoming({ hash, anchor: heading ? undefined : section });
      // Back returns to the article that holds the link, not to the start.
      const here = mapFragment('article', n.id, shared(n.id));
      window.history.replaceState(null, '', window.location.href.split('#')[0] + here);
      openLink(hash);
    }
    return { key, hash: address(), open };
  }
  useLayoutEffect(() => {
    if (!incoming) return;
    // Let the active stage and its outline agree before resolving IDs.
    if (!latest) { setPast(null); return; }
    setIncoming(null);
    const target = parseMapLink(incoming.hash);
    const path = target?.question && paths.find(p => p.id === target.question);
    function unavailable() {
      changeSheet('closed');
      setPanel('unavailable');
    }
    if (!target || (target.question && !path)) return unavailable();
    const { kind, key, section } = target;
    const entry = kind === 'topic' && !branches ? 'group:' + key : key;
    const item = tree.entries.get(entry);
    if ((kind === 'article' || kind === 'topic') && !item) return unavailable();
    let heading;
    if (section) {
      const doc = by.get(key);
      heading = sectionLinks(readArticle(bodyOf(model, doc), doc).outline).find(h => h.key === section);
      if (!heading) return unavailable();
    }
    setPathHistory(path ? [path.id] : []);
    if (kind === 'article') {
      // In Details, following a reading path keeps every subgraph expanded.
      if (grouped > 0 && view === slice.views[0]) {
        choose(key);
        home();
        // A step keeps the full map in sight. A pick from the goals goes to its card.
        if (!incoming.step || incoming.close) setLinked(true);
      } else {
        const level = item.parents.at(-1) ?? key;
        // Keep the card readable. A long topic fits only as a row of dots.
        visit(level, 'reading', { document: key });
      }
      if (bottomReader && path && !section) {
        close(false);
        setSheet('peek');
      } else seek(heading?.i, undefined, incoming.anchor);
      return;
    }
    setSide('right', false);
    const topic = kind === 'topic' ? entry : path && questionTopic(tree, path.members);
    if (topic) visit(topic, 'fit');
    else if (branches) visit('', 'fit', path && { document: path.members[0] });
    else {
      const level = kind === 'home' ? start : 0;
      resetView(level);
      choose(path ? path.members[0] : cardFor(slice.views[level], map.initial));
      home();
      // The first step of a question that spans topics.
      if (path) setLinked(true);
    }
  }, [incoming, latest]);

  useLayoutEffect(() => {
    if (connection && connection.view !== view) close(false);
  }, [connection, view]);
  useLayoutEffect(() => {
    if (panel === 'paths' && !slice.paths.length) close(true);
  }, [panel, slice.paths]);
  useEffect(() => {
    if (!panel) return;
    const p = panelRef.current;
    if (!p) return;
    p.scrollTop = 0;
    const question = panel === 'paths' && (p.querySelector('[data-path-id][aria-pressed=true]') || p.querySelector('[data-path-id]'));
    (question || p.querySelector('input') || p.querySelector('button'))?.focus({ preventScroll: true });
    if (question) question.scrollIntoView?.({ block: 'nearest' });
  }, [panel]);
  function dialogKey(e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      close(true);
    }
    if (e.key !== 'Tab') return;
    const items = [
      ...panelRef.current.querySelectorAll('input,button:not(:disabled),a[href],summary'),
    ].filter((el) => !el.closest('details:not([open])') || el.tagName === 'SUMMARY');
    const first = items[0],
      last = items[items.length - 1];
    if ((e.shiftKey && e.target === first) || (!e.shiftKey && e.target === last)) {
      e.preventDefault();
      (e.shiftKey ? last : first).focus();
    }
  }
  function next(name, icon, title = names[name]) {
    return (
      <button data-tool={name} onClick={() => page(name)}>
        <Icon name={icon} />
        <span>{title}</span>
        <Icon name="right" />
      </button>
    );
  }
  const pos = readingPath?.members.indexOf(n.id) ?? -1;
  function goStep(delta) {
    const id = readingPath?.members[pos + delta];
    if (!id) return;
    if (outside) return compact ? reveal(id) : readOutside(id);
    setIncoming({ hash: mapFragment('article', id, readingPath.id), step: true });
  }
  const articleArea = !outside && (
    <div className="articleArea" ref={main} onScroll={bottomReader ? rememberScroll : undefined}>
      {!opened ? (
        <button className="openArticle" onClick={() => jump(n.id)}>
          Read {n.title} <Icon name="right" />
        </button>
      ) : <article className="text" data-selected={n.id} data-edition={n.revision} key={n.id} tabIndex={-1}>
        {provenance(n) && <div className="provenance">{provenance(n)}</div>}
        {!last && (
          <button className="checkNote" onClick={() => snapshot(frames.length - 1)}>
            Earlier snapshot · Return to latest <Icon name="right" />
          </button>
        )}
        {review(n) && (
          <button className="checkNote" data-freshness={n.freshness} onClick={() => page('links')}>
            {review(n)}
            <Icon name="right" />
          </button>
        )}
        <SourceContext value={sourceState}>
          <ArticleLinks.Provider value={linkedArticle}>{content}</ArticleLinks.Provider>
        </SourceContext>
        {stepsInTopic && (
          <nav className="topicSteps" aria-label="Steps in this topic">
            {stepsInTopic.map((id) => (
              <button key={id} type="button" onClick={() => jump(id)} data-member={id}>
                <small>{no(by.get(id))}</small>
                <span>{by.get(id).short}</span>
                <Icon name="right" />
              </button>
            ))}
          </nav>
        )}
      </article>}
    </div>
  );
  const WholeMap = { star: StarCanvas, stories: StoryCanvas, tree: BranchCanvas }[drawing];
  return (
    <section className="mmDocuments" data-dock="" data-phone={phone || undefined} data-wide={desktop || undefined} data-frame={map.key} data-view={view.id} data-step={step}>
      <div className="scroll" ref={root}>
        <header className="mast" ref={header}>
          <OutlineToggle open={listOpen} onClick={() => toggle('left', !listOpen)} />
          <Wordmark title={map.title} />
          {!last && (
            <button className="past" onClick={() => snapshot(frames.length - 1)} title="Latest snapshot">
              <span>{map.label}</span>
              <Icon name="close" />
            </button>
          )}
          {!latest && (
            <button
              className="past"
              onClick={() => time(map.steps.length)}
              title="Return to the latest stage"
            >
              Stage {step}
              <Icon name="close" />
            </button>
          )}
          {canSwitch && (
            <button type="button" className="level" data-level={showOverview ? 'overview' : 'details'}
              onClick={() => switchView(showOverview ? grouped : 0)}>
              <Icon name={showOverview ? 'fold' : 'unfold'} />
              {showOverview ? 'Overview' : 'Details'}
            </button>
          )}
          {branches && (
            <div className="viewSwitch" role="group" aria-label="Map view">
              {[['star', 'Star', Asterisk], ['stories', 'Stories', Workflow], ['tree', 'Tree', Network]].map(([key, name, Kind]) => (
                <button key={key} type="button" title={name} aria-label={name} aria-pressed={drawing === key}
                  onClick={() => { if (drawing !== key) navigate(null); setDrawing(key); }}>
                  <Kind aria-hidden="true" /><span>{name}</span>
                </button>
              ))}
            </div>
          )}
          <button
            type="button"
            className="more"
            aria-label="Map menu"
            aria-haspopup="dialog"
            aria-expanded={!!panel && panel !== 'paths'}
            data-more=""
            ref={button}
            title="Map menu"
            onClick={() => page('menu')}
          >
            <svg viewBox="0 0 24 24" fill="currentColor" width="21" height="21" aria-hidden="true">
              <circle cx="5" cy="12" r="1.8" />
              <circle cx="12" cy="12" r="1.8" />
              <circle cx="19" cy="12" r="1.8" />
            </svg>
          </button>
          {projectPanel ? (
            <button className="recapToggle articleToggle" type="button"
              aria-label={articleOpen ? 'Hide panel' : host.panel.title} title={articleOpen ? 'Hide panel' : host.panel.title}
              aria-expanded={articleOpen} aria-controls="mm-right" onClick={() => toggle('right', !articleOpen)}>
              <PanelRight size={17} aria-hidden="true" />
            </button>
          ) : !filePreview && <ArticleToggle open={articleOpen} onClick={() => toggle('right', !articleOpen)} />}
        </header>
        {!!slice.paths.length && (
          <nav className="questionBar" aria-label="Reading path" data-path-active={question?.id}>
            <button type="button" className="questionPicker" ref={pathPicker} aria-haspopup="dialog"
              aria-expanded={panel === 'paths'} title={question?.title || names.paths}
              onClick={event => {
                dialogTrigger.current = event.currentTarget;
                page('paths');
              }}>
              <Icon name="list" />
              <span>{question?.title || names.paths}</span>
            </button>
            {question && pos >= 0 && !outside && <PathSteps path={question} pos={pos} goStep={goStep} />}
            <span className="questionStatus" role="status" aria-atomic="true">
              {question && (
                <>
                  <span className="questionAnnounce">{question.title}. </span>
                  {highlight.endpoints.size} of {question.members.length} here
                  <span className="questionAnnounce">
                    {question.members.includes(n.id) ? '. Selected article included.' : '. Selected article outside this question.'}
                  </span>
                </>
              )}
            </span>
            {question && pathHistory.length > 1 && (
              <button type="button" aria-label="Back from path" title="Previous question" onClick={() => leavePath(false)}>
                <Icon name="back" />
              </button>
            )}
            {question && (
              <button type="button" data-path-clear="" aria-label="Clear highlight" onClick={() => leavePath(true)}>
                <Icon name="close" /> Clear
              </button>
            )}
          </nav>
        )}
        {!!navigation?.path.length && (
          <LevelTrail path={navigation.path} tree={tree} back={returnTo} vertical={vertical}
            move={(end) => visit(navigation.path.at(-1), end ? 'exit' : 'entry')} />
        )}
        <div className="graphArea outlineLayout" data-side={lastSide}>
          <Rail side="left" open={listOpen}>
            <MapOutline open={listOpen} active={currentRow} tree={tree} onSelect={locate}
              onClose={() => dismiss('left')} search={search} onPick={readResult} />
          </Rail>
          <div className="outlineCanvas" ref={graph} tabIndex={-1}>
            {branches ? <WholeMap slice={slice} by={by} view={view} selected={n.id} jump={openTopic} choose={choose}
              onCounter={openCounter} highlight={storyLight?.marked.size ? storyLight : null} marks={goals?.marks} calm={projectPanel && !row} unlight={() => setPathHistory([])}
              navigation={trailCamera || navigation} readCamera={readCamera} phone={phone} sheet={sheet}
              inspect={(wire, trigger) => {
                setConnection({ wire, view, trigger });
                page('connection');
              }} /> : <Canvas
              phone={phone}
              sheet={sheet}
              desktop={desktop}
              listOpen={listOpen}
              navigation={trailCamera || navigation}
              linked={linked}
              highlight={highlight?.marked.size ? highlight : null}
              marks={goals?.marks}
              readCamera={readCamera}
              view={view}
              inspect={(wire, trigger) => {
                setConnection({ wire, view, trigger });
                page('connection');
              }}
              slice={slice}
              by={by}
              selected={n.id}
              jump={openTopic}
              onCounter={openCounter}
              filePreview={filePreview}
              zoomTopic={autoZoom ? zoomTopic : null}
            />}
            {goals && (
              <GoalBox goals={goals} active={goal} pos={goal ? pos : -1} goStep={goStep} open={goalsOpen}
                setOpen={setGoalsOpen} pick={pickGoal} clear={() => setPathHistory([])} read={readGoal}
                reading={n.id} show={showMark} />
            )}
            {foldError && (
              <button className="checkNote" onClick={() => switchView(0)}>
                This combination cannot preserve the links. Open the full map <Icon name="right" />
              </button>
            )}
          </div>
          {projectPanel ? (
            <Rail side="right" open={articleOpen}>
              <ArticleLinks.Provider value={linkedArticle}><host.panel.View
                row={row} index={recap} depth={stack.length} model={model}
                slice={slice} initial={map.initial} useArticle={host.useArticle} review={review}
                select={showArticle} query={trail?.query} section={trail?.section} preview={filePreview ? preview : null}
                follow={entry => readTrail([...stack.slice(-39), entry.key])}
                back={() => readTrail(stack.slice(0, -1))} clear={() => { readTrail([]); setPathHistory([]); }}
                close={() => dismiss('right')} inspect={() => page('links')} /></ArticleLinks.Provider>
            </Rail>
          ) : !filePreview && <Rail side="right" open={articleOpen}>
            <header className="articleHead">
              <strong>Article</strong>
              {outline.length > 0 && (
                <button type="button" className="toc" aria-label="Article sections" title="Article sections" data-outline=""
                  onClick={e => { dialogTrigger.current = e.currentTarget; page('contents'); }}>
                  <Icon name="list" />
                </button>
              )}
              <button type="button" className="closeArticle" aria-label="Close article" title="Close article"
                onClick={() => dismiss('right')}>
                <Icon name="close" />
              </button>
            </header>
            {!bottomReader && articleArea}
          </Rail>}
        </div>
      </div>
      {bottomReader && (
        <ArticleSheet mode={sheet} change={changeSheet} root={root} main={main} title={n.title} panel={panel}
          contents={outline.length ? () => { dialogTrigger.current = document.activeElement; page('contents'); } : null}>
          {articleArea}
        </ArticleSheet>
      )}
      {panel && (
        <div className="shade" onClick={() => close(true)}>
          <div
            className="dialog"
            role="dialog"
            aria-label={names[panel]}
            ref={panelRef}
            aria-modal="true"
            onKeyDown={dialogKey}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="dialogTitle">
              {panel !== 'menu' && panel !== 'connection' && (
                <button title="Back" aria-label="Back" data-back="" onClick={() => page('menu')}>
                  <Icon name="back" />
                </button>
              )}
              <b>{names[panel]}</b>
              <button aria-label="Close" onClick={() => close(true)} data-close="">
                <Icon name="close" />
              </button>
            </div>
            <div className="actions">
              {panel === 'unavailable' && (
                <p role="status">This destination is missing from the current map. Open the contents to find another topic.</p>
              )}
              {panel === 'menu' && shareLinks && latest && next('share', 'share')}
              {panel === 'share' && <Share doc={n} tree={tree} path={readingPath} goal={!!goal} outline={outline} open={openLink} />}
              {panel === 'connection' && connection?.view === view && (
                <Connection wire={connection.wire} graph={slice.graph} by={by} view={view} />
              )}
              {panel === 'menu' && next('all', 'list')}
              {(panel === 'menu' || panel === 'paths') && slice.paths.map(p => (
                <button key={p.id} type="button" data-path-id={p.id} aria-pressed={p === readingPath}
                  onClick={() => readPath(p.id)}>
                  <Icon name="unfold" />
                  <span>{p.title}</span>
                  {p.members.includes(n.id) && <small>№ {n.no}</small>}
                </button>
              ))}
              {panel === 'menu' && (
                <>
                  {(frames.length > 1 || map.sha) && next('snapshots', 'clock')}
                  {git && <host.git.Report git={git} openNode={jump} />}
                  {map.steps.length > 1 && next('history', 'clock')}
                  {slice.views.map(
                    (v, i) =>
                      v &&
                      v !== view && (
                        <button key={v.id} data-mode={i} data-view-id={v.id} onClick={() => switchView(i)}>
                          <Icon name={v.groups.size ? 'fold' : 'unfold'} />
                          <span>{i === 0 ? 'Show full map' : v.title}</span>
                        </button>
                      ),
                  )}
                  {latest && canSwitch && (
                    <SemanticZoomSwitch
                      active={autoZoom}
                      toggle={() => switchView(autoZoom ? 0 : grouped, !autoZoom)}
                    />
                  )}
                  <div className="docMenu">
                    <strong>{n.title}</strong>
                    <div>
                      {[label(roles, n.kind), n.by, label(states, n.state), provenance(n), review(n)]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                    <code>
                      {map.key}/{n.id}@{n.revision.slice(0, 12)}
                    </code>
                  </div>
                  {filePreview && (
                    <button data-preview="" onClick={() => preview(n.id)}>
                      <Icon name="external" /> Open Markdown in BB
                    </button>
                  )}
                  {outline.length > 0 && next('contents', 'list')}
                  {next('links', 'unfold', 'Links for this topic')}
                  {sources.length > 0 && next('sources', 'list', 'Sources · ' + sources.length)}
                  {git && <host.git.Bindings git={git} node={n} openNode={jump} />}
                </>
              )}
              {panel === 'history' && <History steps={map.steps} step={step} time={time} />}
              {panel === 'snapshots' &&
                frames
                  .map((f, index) => (
                    <button
                      key={index}
                      data-snapshot={index}
                      className="line"
                      aria-pressed={index === frame}
                      onClick={() => snapshot(index)}
                    >
                      <small>{f.sha?.slice(0, 8) || '—'}</small>
                      <span>{f.label}</span>
                    </button>
                  ))
                  .reverse()}
              {panel === 'all' && (
                <DocumentSearch source={search} active={n.id} onPick={readResult}>
                  {(hidden) => !hidden && slice.docs.map((d) => (
                    <button
                      className="line"
                      key={d.id}
                      data-open={d.id}
                      aria-pressed={d.id === n.id}
                      onClick={() => jump(d.id)}
                    >
                      <small>{no(d)}</small>
                      <span>{d.title}</span>
                    </button>
                  ))}
                </DocumentSearch>
              )}
              {panel === 'contents' && (
                <>
                  <button className="line" data-intro="" onClick={() => seek()}>
                    <span>Top of document</span>
                  </button>
                  {outline.map(({ i, depth, title }) => (
                    <button
                      key={i}
                      data-go={i}
                      className={depth > 2 ? 'line sub' : 'line'}
                      onClick={() => seek(i)}
                    >
                      <span>{title}</span>
                    </button>
                  ))}
                </>
              )}
              {['links', 'incoming', 'outgoing'].includes(panel) && (host.Links ? (
                <host.Links key={n.id} model={model} n={n} jump={jump} direction={panel} useArticle={host.useArticle} />
              ) : (
                <Links
                  direction={panel}
                  n={n}
                  by={by}
                  view={view}
                  graph={slice.graph}
                  jump={jump}
                  available={slice.available}
                  frames={frames}
                  frame={frame}
                  changeFrame={filePreview ? ({ frame, focus }) => preview(focus, frame) : changeFrame}
                />
              ))}
              {panel === 'sources' && n.materials?.length > 0 && <Materials items={n.materials} />}
              {panel === 'sources' &&
                sources.slice(n.materials?.length || 0).map((address, i) => {
                  const href = sourceLink(address);
                  return (
                    <div key={i} className="sourceRow">
                      {href ? (
                        <a
                          href={href}
                          target="_blank"
                          rel="noopener noreferrer nofollow"
                          referrerPolicy="no-referrer"
                        >
                          {address}
                        </a>
                      ) : host.Address ? (
                        <host.Address address={address} />
                      ) : (
                        <code>{address}</code>
                      )}
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
