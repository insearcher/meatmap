import { readingFit } from './reading-fit.js';
import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Handle, MarkerType, Position, ReactFlow, ViewportPortal } from '@xyflow/react';
import { DirectionSwitch, useVertical } from './direction.jsx';
import { CardFooter, CardMeta } from './card.jsx';
import { cardDetails, cardSize, cardTone } from '../core/card-data.mjs';
import { screenAxes, topicCurve } from './orientation.js';
import { fitLevel } from './map-outline.js';
import { projectBoundary, savedViewport } from './group-view.js';
import { detours, visibleWires } from './visible-wires.js';
import { anchoredViewport, changedTopics, leavingCards, projectViewport, topicsViewport, zoomDirection, zoomHit, zoomPoint } from './topic-zoom.js';
import { CardMark } from './goals.jsx';
import { cardMark } from '../core/goals.mjs';
import { roles, states, label, no, provenance, review } from './document-labels.js';
import { Icon } from './document-icon.jsx';

const { width: NW, step: DX } = cardSize;
const controls = 42;
const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export function Topic({ data, leaving = false }) {
  const { n, related, chosen, count, h, mini, warning } = data;
  const { counts, state, total } = data.details;
  const bundle = count > 0;
  const shown = bundle ? state : n.state;
  const status = label(states, shown);
  const tiny = n.tiny || n.short || n.title;
  const classes = [
    'item mapCard',
    mini && 'mini',
    chosen ? 'chosen' : related && 'related',
    count > 0 && 'bundle',
    leaving ? 'leaving' : data.entering && 'entering',
    warning && 'fresh',
  ]
    .filter(Boolean)
    .join(' ');
  // The graph ID survives a fold. Restart the face animation even if the
  // reader reverses direction before the previous transition finishes.
  return (
    <div
      key={count ? 'cover' : 'document'}
      style={{ height: h, '--nameFit': data.nameFit && data.nameFit + 'px' }}
      data-doc={leaving ? undefined : n.id}
      data-path={data.path}
      data-number={n.no} data-purpose={data.goal || undefined}
      data-compact={data.compact || undefined}
      data-kind={n.kind}
      data-tone={cardTone(shown, warning)}
      className={classes}
    >
      {!leaving && <Handle type="target" position={data.vertical ? Position.Top : Position.Left} isConnectable={false} />}
      <CardMeta
        kind={n.kind}
        bundle={bundle}
        label={data.face?.label ?? (bundle ? <>{count + 1}<span className='countUnit'> articles</span></> : label(roles, n.kind))}
        number={bundle ? '' : no(n)}
        state={shown}
        status={data.face?.status ?? (bundle && shown && shown !== 'done' ? status + ' · ' + total : status)}
        warning={!bundle && warning}
        compact={mini}
      />
      {mini ? (
        <div className="tiny" style={{ fontSize: Math.max(14, Math.min(40, h - 58, 217 / tiny.length)) }}>
          {tiny}
        </div>
      ) : (
        <div className="short">{n.short || n.title}</div>
      )}
      {!mini && <CardFooter counts={counts} labels={data.labels} bundle={bundle}
        onOpen={!leaving && ((key, trigger) => data.onCounter(n.id, key, trigger))} />}
      {data.mark && <CardMark mark={data.mark} mini={mini} vertical={data.vertical} />}
      {data.pathCount > 0 && bundle && <span className="memberAmount">{data.pathCount}</span>}
      {!leaving && <Handle type="source" position={data.vertical ? Position.Bottom : Position.Right} isConnectable={false} />}
    </div>
  );
}

function Curve({ sourceX: x, sourceY: y, targetX: X, targetY: Y, markerEnd, style, data }) {
  const path = topicCurve(...(data.ends || [x, y, X, Y]), data.via, data.vertical);
  return (
    <>
      <path
        className={'react-flow__edge-path' + (data.entering ? ' entering' : '')}
        d={path}
        data-path={data.path}
        data-scope={data.wire.scope || undefined} data-line={data.wire.a + ' ' + data.wire.b}
        fill="none"
        markerEnd={data.undirected ? undefined : markerEnd}
        style={style}
      />
      <path className="connectionHit" d={path} fill="none" stroke="transparent"
        strokeWidth={18} vectorEffect="non-scaling-stroke" />
    </>
  );
}
const nodeTypes = { topic: Topic },
  edgeTypes = { curve: Curve };

function Boundary({ ports, vertical }) {
  const marker = useId();
  return (
    <ViewportPortal>
      <svg className="levelWires" aria-hidden="true">
        <defs>
          <marker id={marker} refX="5" refY="3" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0 .2L5.4 3L0 5.8" stroke="currentColor" fill="none" />
          </marker>
        </defs>
        {ports.routes.map(({ id, entering, start, end, via }) => (
          <path key={String(entering) + id} data-boundary={entering ? 'in' : 'out'}
            d={topicCurve(...start, ...end, via, vertical)}
            stroke="currentColor" fill="none" strokeWidth="1.7" markerEnd={'url(#' + marker + ')'} />
        ))}
        {[ports.start, ports.end].map(([x, y], i) => (
          <circle key={i} data-port={i ? 'exit' : 'entry'} cx={x} cy={y} r={5} fill="currentColor" />
        ))}
      </svg>
    </ViewportPortal>
  );
}

export function Canvas({ sheet = 'closed', view, slice, by, selected, jump, zoomTopic, filePreview, inspect, navigation, readCamera, listOpen, presentation, onCounter, highlight, marks, linked = false, phone = false, desktop = false }) {
  const compact = !!presentation && !!slice.paths.length && !!view.boundary && !view.groups.size && view.ns.length > 5;
  const vertical = useVertical();
  const host = useRef(null);
  const gesture = useRef(null);
  const cameraChoice = useRef(null);
  const start = useRef(selected);
  const anchor = useRef(null);
  const previous = useRef(null);
  const [motion, setMotion] = useState(null);
  const moving = motion?.view === view ? motion : null;
  const [size, measure] = useState(700);
  const panel = document.documentElement.hasAttribute('data-mm-panel');
  const edgeToEdge = desktop || !!presentation?.full || panel;
  const full = phone || edgeToEdge;
  const inset = edgeToEdge ? 0 : controls;
  const copy = presentation?.labels;
  const [canvasHeight, measureHeight] = useState(0);
  const NH = compact ? 102 : phone ? (canvasHeight < 510 ? 180 : 208) : cardSize.height;
  const DY = (NH + 24) / 1.22;
  const [rf, connect] = useState(null);
  const [scale, saveScale] = useState(1);
  const details = useMemo(() => cardDetails(view, slice.graph, by,
    presentation?.materialCount ?? (n => slice.sources.get(n.id).size), review),
    [view, slice, by, presentation]);
  const mini = !!zoomTopic && scale < 0.38;
  const { nodes, edges, height, viewport, ports } = useMemo(() => {
    const axes = screenAxes(vertical, NW, NH, DX, DY);
    const handles = vertical
      ? [
          { type: 'target', position: Position.Top, x: NW / 2 - 0.5, y: 0 },
          { type: 'source', position: Position.Bottom, x: NW / 2 - 0.5, y: NH - 1 },
        ]
      : [
          { type: 'target', position: Position.Left, x: 0, y: NH / 2 - 0.5 },
          { type: 'source', position: Position.Right, x: NW - 1, y: NH / 2 - 0.5 },
        ];
    const near = new Set(
      view.es.filter((e) => e.a === selected || e.b === selected).flatMap((e) => [e.a, e.b]),
    );
    const nodes = view.ns.map(({ id, x, y, short, tiny }) => {
      const [cx, cy] = axes.point(x, y);
      const doc = by.get(id);
      const n = { ...doc, short: short || doc.short, tiny: tiny || doc.tiny };
      const members = view.groups.get(id) || [];
      const info = details.get(id);
      const face = presentation?.card(n, members.length, info);
      const warning = review(n) || (members.some((m) => review(by.get(m))) ? 'This group needs review' : '');
      const membersLabel = members.length ? members.length + (members.length === 1 ? ' member' : ' members') : '';
      const title = [n.title, label(roles, n.kind), provenance(n), membersLabel, label(states, n.state), warning]
        .filter(Boolean)
        .join(' · ');
      return {
        id,
        type: 'topic',
        width: NW,
        height: NH,
        handles,
        position: { x: cx - NW / 2, y: cy - NH / 2 },
        ariaLabel: face?.title ?? title,
        ariaRole: 'button',
        data: {
          n,
          face,
          details: info,
          labels: copy,
          onCounter,
          vertical,
          h: NH,
          mini,
          compact,
          goal: id === view.goal,
          path: highlight ? (highlight.marked.has(id) || (id === view.goal) ? 'lit' : 'context') : undefined,
          pathCount: highlight?.marked.get(id),
          mark: cardMark(marks, [id, ...(view.groups.get(id) || [])]),
          chosen: id === selected,
          related: near.has(id),
          warning,
          count: members.length,
          entering: moving?.changed.has(id),
        },
      };
    });
    const captions = new Map(nodes.map(({ id, data }) => [id, data.n.short]));
    const pos = new Map(nodes.map(n => [n.id, n.position]));
    const wires = visibleWires(view.es);
    // An overview of topics can have an arrow for almost every pair of them.
    const extra = view.groups.size && !view.boundary ? detours(wires) : new Set();
    const edges = wires.map((e, i) => {
      const start = pos.get(e.a), end = pos.get(e.b);
      const lit = highlight && ((e.scope && highlight.marked.has(e.b)) || e.raw.some(i => highlight.sources.has(i)));
      const singleCover = highlight && highlight.marked.size === 1 && view.groups.has(selected) && highlight.marked.has(selected);
      const hot = highlight && !singleCover ? lit : (e.a === selected || e.b === selected || e.pinned);
      const outlineLink = lit && e.raw.length && e.raw.every(i => slice.graph[i]?.rel === 'section');
      const color = outlineLink ? 'var(--contents-wire)' : lit ? 'var(--trail)' : highlight && !singleCover ? 'var(--rest)' : hot ? 'var(--accent-mm)' : 'var(--edge-mm)';
      return {
        id: 'wire-' + i,
        source: e.a,
        target: e.b,
        type: 'curve',
        ariaRole: 'button',
        ariaLabel: copy?.edge?.(captions.get(e.a), captions.get(e.b)) ??
          'Explain connection between ' + captions.get(e.a) + ' and ' + captions.get(e.b),
        data: {
          wire: e,
          ends: vertical
            ? [start.x + NW / 2, start.y + NH, end.x + NW / 2, end.y]
            : [start.x + NW, start.y + NH / 2, end.x, end.y + NH / 2],
          path: highlight ? (lit ? 'lit' : 'context') : undefined,
          vertical,
          via: (e.via || []).map(([x, y]) => axes.point(x, y)),
          undirected: e.undirected,
          entering: moving?.changed.has(e.a) || moving?.changed.has(e.b),
          extra: extra.has(e) && !lit && !e.pinned,
        },
        style: {
          stroke: color,
          strokeDasharray: outlineLink ? '6 9' : e.scope ? (lit ? '1 8' : '1 7') : e.dash === '8 4' && lit ? '11 9' : e.dash,
          strokeLinecap: 'round',
          strokeWidth: outlineLink ? 2.8 : lit ? 3.8 : hot ? 1.85 : 1.65,
          opacity: hot ? 1 : 0.97,
        },
        markerEnd: e.undirected || !e.raw.length ? undefined : { type: MarkerType.Arrow, color, width: lit ? 7 : 12, height: lit ? 7 : 12, strokeWidth: lit ? 1.85 : 1.55 },
      };
    });
    const ports = projectBoundary(view.boundary, axes, NW, NH, nodes);
    const limits = ports ? [ports.start, ports.end] : [];
    const xmin = Math.min(...nodes.map((n) => n.position.x), ...limits.map(([x]) => x - 5)),
      xmax = Math.max(...nodes.map((n) => n.position.x + NW), ...limits.map(([x]) => x + 5));
    const ymin = Math.min(...nodes.map((n) => n.position.y), ...limits.map(([, y]) => y - 5)),
      ymax = Math.max(...nodes.map((n) => n.position.y + NH), ...limits.map(([, y]) => y + 5));
    const width = xmax - xmin,
      high = ymax - ymin;
    // A horizontal overview may be only one row high. The contents overlay
    // still needs room for its search field and several selectable hits.
    const height = (full && canvasHeight) || Math.max(listOpen ? 360 : 0, Math.min(
      vertical ? 520 : size > 570 ? 455 : 333,
      Math.max(
        view.zoomHeight || 0,
        nodes.length > 4 ? 209 : 126,
        Math.ceil(high * Math.min(1.02, (size - 32) / width)) + 34 + controls,
      ),
    ));
    const area = height - controls;
    const zoom = Math.min(presentation?.maxFit ?? 1.05, Math.max(1, size - 24) / width, (area - 28) / high);
    return {
      nodes,
      edges,
      height,
      ports,
      viewport: {
        x: (size - (xmin + xmax) * zoom) / 2,
        y: inset + (area - (ymin + ymax) * zoom) / 2,
        zoom,
      },
    };
  }, [view, by, selected, mini, size, moving, canvasHeight, vertical, full, inset, listOpen, presentation, details, onCounter, copy, highlight, NH, DY, compact]);

  // A card under the pointer or the keyboard focus shows all of its links, and
  // so does a card the reader chose.
  const [pointed, point] = useState(null);
  const over = pointed?.view === view ? pointed.id : null;
  const first = useRef(selected);
  const chosen = selected !== first.current;
  const shown = useMemo(() => edges.flatMap((e) => {
    const near = over && (e.source === over || e.target === over);
    const own = chosen && (e.source === selected || e.target === selected);
    if (e.data.extra && !near && !own) return [];
    if (!near || e.data.path === 'lit') return [e];
    const color = 'var(--accent-mm)';
    return [{ ...e, style: { ...e.style, stroke: color, strokeWidth: Math.max(1.85, e.style.strokeWidth) },
      markerEnd: e.markerEnd && { ...e.markerEnd, color } }];
  }), [edges, over, chosen, selected]);

  useLayoutEffect(() => {
    const obs = new ResizeObserver(([e]) => {
      measure(Math.round(e.contentRect.width) || 700);
      if (full && e.contentRect.height > 0) measureHeight(Math.max(80, Math.round(e.contentRect.height)));
    });
    obs.observe(host.current);
    measure(host.current.clientWidth || 700);
    return () => obs.disconnect();
  }, [full]);
  // Capture the outgoing cards in screen coordinates before moving the
  // camera. History changes must never leave the previous edition on screen.
  useLayoutEffect(() => {
    const old = previous.current;
    previous.current = { view, slice, by, nodes, viewport, width: size, height, vertical };
    if (!old) return;
    const turning = old.vertical !== vertical;
    if (!turning && old.view === view) {
      if (rf && old.width !== size && cameraChoice.current?.view === view &&
          cameraChoice.current.fit === false && !anchor.current) {
        const before = { width: old.width, height: old.height };
        const camera = rf.getViewport();
        const hit = zoomHit(old.nodes, camera, before, null, selected);
        if (hit) anchor.current = { view, id: hit.id, hit, scale: camera.zoom, before };
      }
      return;
    }
    // A project tab can start closer than the fit scale. Only carry an
    // explicit pan or zoom across a turn, not that automatic opening crop.
    const manual = cameraChoice.current?.view === view && !cameraChoice.current.fit;
    // A semantic zoom already knows which replacement card to follow.
    // Reuse it even when a sibling is closer to the center of the canvas.
    if (turning && manual && anchor.current?.view === view) return setMotion(null);
    if (turning) anchor.current = null;
    if (rf && (turning ? manual : full && old.by !== by)) {
      // On an edit keep a zoomed reader on the same visible topic. A fitted
      // overview should instead refit to include any newly added branches.
      const camera = rf.getViewport();
      const before = { width: old.width, height: old.height };
      const hit = zoomHit(old.nodes, camera, before, null, selected);
      if (hit && camera.zoom > old.viewport.zoom + 0.02)
        anchor.current = { view, id: hit.id, hit, scale: camera.zoom, before };
    }
    if (turning || old.slice !== slice || reducedMotion()) return setMotion(null);
    const changed = changedTopics(old.view, view);
    if (!changed.size) return setMotion(null);
    const camera = rf?.getViewport() ?? old.viewport;
    const leaving = leavingCards(old.nodes, changed, camera, old);
    setMotion({ view, changed, leaving });
  }, [rf, view, slice, nodes, viewport, size, height, vertical]);
  useEffect(() => {
    if (!motion) return;
    // Drop the non-interactive faces after the longest CSS animation (355 ms).
    const timer = setTimeout(() => setMotion(null), 420);
    return () => clearTimeout(timer);
  }, [motion]);

  const { x, y, zoom } = viewport;
  const lastNavigation = useRef(null);
  const lastFrame = useRef(null);
  useLayoutEffect(() => {
    readCamera.current = () => rf && { width: size, height, vertical, camera: rf.getViewport() };
    return () => { readCamera.current = null; };
  }, [rf, size, height, vertical, readCamera]);
  useLayoutEffect(() => {
    if (rf) {
      gesture.current = null;
      // A soft keyboard or the browser toolbar can change only the height.
      // Keep the user's pan and zoom, but still refit a fitted overview.
      const prior = lastFrame.current;
      lastFrame.current = { phone, view, size, vertical, navigation };
      if (prior?.view === view && prior.size === size &&
          prior.vertical === vertical && prior.navigation === navigation &&
          cameraChoice.current?.view === view && cameraChoice.current.fit === false &&
          !anchor.current) return;
      const request = navigation?.view === view ? navigation : null;
      const fresh = request && request !== lastNavigation.current;
      lastNavigation.current = request;
      if (request && request.action !== 'zoom' && (fresh || cameraChoice.current?.request === request)) {
        const area = { width: size, height: height - controls, top: inset };
        let next = savedViewport(request.pose, { width: size, height, vertical });
        if (!next && request.action === 'fit' && view.boundary) {
          next = readingFit(nodes, selected, area, phone, vertical, sheet, true);
        }
        if (!next && (request.action === 'reading' || (request.action === 'return' && view.groups.size && !view.boundary))) {
          next = readingFit(nodes, selected, area, phone, vertical, sheet, false);
        }
        if (!next && ports && (request.action === 'entry' || request.action === 'exit')) {
          const end = request.action === 'exit';
          const [px, py] = end ? ports.end : ports.start;
          const z = Math.min(1.05, (size - 32) / NW, (area.height - 32) / NH);
          const position = (length) => end ? length - 14 : 14;
          if (z > 0) next = {
            x: (vertical ? size / 2 : position(size)) - px * z,
            y: area.top + (vertical ? position(area.height) : area.height / 2) - py * z,
            zoom: z,
          };
        }
        // A one-card level also has an entry and an exit. Only frame the
        // individual card when the reader explicitly picked a document.
        const frame = request.action === 'frame', trail = request.action === 'trail';
        if (!next && (frame || trail || (request.ids.size === 1 && (request.action !== 'fit' || view.ids.size > 1)))) {
          const cells = nodes.filter((n) => request.ids.has(n.id)).map((n) => ({
            x: n.position.x + n.width / 2, y: n.position.y + n.height / 2, w: n.width, h: n.height,
          }));
          next = frame ? fitLevel(cells, area, 1.28, 38) : fitLevel(cells, area, trail ? 1 : 1.5);
          if (trail && viewport.zoom >= 0.58) next = viewport;
          else if (trail && next && next.zoom < 0.38)
            next = projectViewport(nodes, request.document, area, viewport, vertical, area.top);
        }
        if (!next && request.action === 'open' && viewport.zoom < 0.55) {
          const first = ports?.routes.find((r) => r.entering)?.id;
          next = presentation?.opening?.(nodes, view, area, vertical)
            ?? projectViewport(nodes, first || selected, area, viewport, vertical, area.top);
        }
        next ??= viewport;
        if (next) {
          anchor.current = null;
          cameraChoice.current = { view, request };
          rf.setViewport(next, { duration: fresh && !reducedMotion() ? 260 : 0 });
          saveScale(next.zoom);
          return;
        }
      }
      const target = anchor.current;
      // Showing a new article can add or remove a scrollbar. Keep the anchor
      // through that second ResizeObserver pass, until the reader moves again.
      if (target?.view !== view) anchor.current = null;
      const node = target?.view === view && nodes.find((n) => n.id === target.id);
      const bounds = { width: size, height };
      // The full map of a grouped project fits the window. The narrow project
      // panel opens it near the current topic instead.
      const expanded = !panel && view === slice.views[0] && slice.views.some(v => v?.id === 'main:fold' && v.groups.size);
      const fit = expanded || (cameraChoice.current?.view === view && cameraChoice.current.fit);
      // On very large maps fitting every card can shrink the text to a few
      // pixels. Keep all nodes on the canvas and the fit button available.
      const focus = !request && (full || (!zoomTopic && zoom < 0.38));
      let camera = node
        ? anchoredViewport(node, target.hit, target.scale, bounds, target.before)
        : focus && !fit
          ? projectViewport(nodes, selected, { width: size, height: height - controls }, viewport, vertical, inset)
          : viewport;
      if (desktop && vertical && focus && !fit && !node && !cameraChoice.current) {
        const top = Math.min(...nodes.map(n => n.position.y));
        const first = nodes.find(n => n.id === selected);
        if (first?.position.y === top) {
          const second = Math.min(...nodes.map(n => n.position.y).filter(y => y > top));
          const opening = nodes.filter(n => n.position.y <= second);
          const left = Math.min(...opening.map(n => n.position.x));
          const right = Math.max(...opening.map(n => n.position.x + n.width));
          const z = Math.min(camera.zoom, (size - 44) / (right - left));
          if (z >= 0.62) camera = { zoom: z, x: (size - (left + right) * z) / 2, y: 20 - top * z };
        }
      }
      // Until the reader picks a card, the narrow panel shows the topics.
      if (selected !== start.current) start.current = null;
      if (panel && size < 790 && start.current && focus && !fit && !node && view.groups.size) {
        const open = id => ['active', 'review', 'me', 'them'].includes(details.get(id)?.state);
        const topics = new Map([...view.groups.keys()].map(id => [id, open(id)]));
        camera = topicsViewport(nodes, topics, { width: size, height: height - controls }, camera, inset);
      }
      // Follow a link up to its card until the reader moves the map.
      const close = linked && zoom < 0.38 && cameraChoice.current?.view !== view;
      if (expanded && !node && (close || (phone && sheet === 'peek'))) {
        const area = { width: size, height: height - controls, top: inset };
        camera = readingFit(nodes, selected, area, phone, vertical, sheet, !close) ?? camera;
      }
      rf.setViewport(camera);
      saveScale(camera.zoom);
    }
  }, [rf, x, y, zoom, view, size, height, vertical, navigation, linked, phone, desktop, inset, selected, sheet]);

  function startMove(event, v) {
    // Fit, resize and layout changes also emit move events without a source.
    if (event) {
      setMotion(null);
      cameraChoice.current = { view, fit: false };
      anchor.current = null;
      gesture.current = { view, start: v.zoom };
    }
  }
  function trackMove(event) {
    const g = gesture.current;
    if (!zoomTopic || !g || !event || (event.type !== 'wheel' && event.touches?.length !== 2)) return;
    g.point = zoomPoint(event, host.current.getBoundingClientRect());
  }
  function endMove(_, v) {
    const g = gesture.current;
    gesture.current = null;
    saveScale(v.zoom);
    if (!zoomTopic || g?.view !== view || (!g.point && !g.button)) return;
    const direction = zoomDirection(g.start, v.zoom);
    if (!direction) return;
    const hit = zoomHit(nodes, v, { width: size, height }, g.point, selected);
    const target = zoomTopic(hit?.id, direction, height);
    if (target && hit) {
      cameraChoice.current = { view: target.view, fit: false };
      anchor.current = { ...target, hit, scale: Math.min(1.05, v.zoom), before: { width: size, height } };
    }
  }
  function zoomBy(inward) {
    if (!rf) return;
    setMotion(null);
    anchor.current = null;
    cameraChoice.current = { view, fit: false };
    gesture.current = { view, start: rf.getViewport().zoom, button: true };
    const duration = reducedMotion() ? 0 : 110;
    if (inward) rf.zoomIn({ duration });
    else rf.zoomOut({ duration });
  }

  function activate(id) {
    // BB opening a file can narrow the chat. Keep the chosen card in the
    // same part of the remaining canvas instead of fitting the entire graph.
    if (filePreview && rf) {
      const card = nodes.find((n) => n.id === id);
      if (card) {
        const v = rf.getViewport();
        const x = v.x + (card.position.x + card.width / 2) * v.zoom;
        const y = v.y + (card.position.y + card.height / 2) * v.zoom;
        anchor.current = {
          view, id, scale: v.zoom, hit: { x, y, dx: 0, dy: 0 }, before: { width: size, height },
        };
      }
      return jump(id);
    }
    const overview = cameraChoice.current?.fit || rf?.getViewport().zoom < .385;
    if (overview && ['reading', 'fit'].includes(navigation?.action) && !view.groups.has(id)) {
      anchor.current = null;
      cameraChoice.current = { view, request: navigation };
      const area = { width: size, height: height - controls, top: inset };
      const camera = readingFit(nodes, id, area, phone, vertical, phone ? 'peek' : sheet, false);
      if (camera) {
        rf?.setViewport(camera);
        saveScale(camera.zoom);
      }
    }
    jump(id);
  }
  function keyDown(e) {
    if (e.target.closest('[data-counter]') || (e.key !== 'Enter' && e.key !== ' ')) return;
    const trigger = e.target.closest('.react-flow__edge');
    if (trigger) {
      const edge = edges.find((edge) => edge.id === trigger.dataset.id);
      if (edge) {
        e.preventDefault();
        inspect(edge.data.wire, trigger);
      }
      return;
    }
    const id = e.target.closest('.react-flow__node')?.getAttribute('data-id');
    if (id) {
      e.preventDefault();
      activate(id);
    }
  }
  return (
    <div className="canvasWrap" style={{ '--readScale': Math.max(.38, scale) }} data-highlight={!!highlight || undefined} data-distant={presentation && scale < .2 || undefined}>
      <div className="diagram" style={{ height: full ? '100%' : height }} ref={host}
        onFocus={(e) => { if (e.target.matches('.react-flow__node:focus-visible')) point({ view, id: e.target.dataset.id }); }}
        onBlur={() => point(null)}>
        <ReactFlow
          nodes={nodes}
          edges={shown}
          minZoom={Math.min(0.12, zoom)}
          maxZoom={2.2}
          onInit={connect}
          defaultViewport={viewport}
          onMoveStart={startMove}
          onMove={trackMove}
          onMoveEnd={endMove}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          nodesDraggable={false}
          nodesConnectable={false}
          edgesFocusable
          elementsSelectable={false}
          nodesFocusable
          zoomOnScroll={full}
          zoomOnDoubleClick={false}
          zoomOnPinch
          // A pinch needs an enabled drag surface even when zoom only scales the map.
          panOnDrag
          preventScrolling={full}
          selectionKeyCode={null}
          deleteKeyCode={null}
          panActivationKeyCode={null}
          onNodeClick={(_, v) => activate(v.id)}
          onNodeMouseEnter={(_, v) => point({ view, id: v.id })}
          onNodeMouseLeave={() => point(null)}
          onEdgeClick={(event, edge) => inspect(edge.data.wire, event.currentTarget)}
          onKeyDown={keyDown}
          aria-label={copy?.map ?? 'Topic map'}
        >
          {ports && <Boundary ports={ports} vertical={vertical} />}
        </ReactFlow>
        {moving && (
          <div className="departingCards" aria-hidden="true">
            {moving.leaving.map(({ id, data, left, top, zoom }) => (
              <div key={id} style={{ left, top, width: NW, transform: 'scale(' + zoom + ')' }}>
                <Topic data={data} leaving />
              </div>
            ))}
          </div>
        )}
      </div>
      {highlight && !phone && size > 580 && edges.some(e => e.style.stroke === 'var(--contents-wire)') &&
        <div className="lineKey">
          {edges.some(e => e.style.stroke === 'var(--trail)')&&<span>Evidence &amp; next steps</span>}<span className="dotted">Contents</span>
        </div>}
      <div className="zoomTools" aria-label={copy?.tools ?? 'Map controls'}>
        <button
          className="tool"
          aria-label={copy?.out ?? 'Zoom out'}
          title={copy?.out ?? 'Zoom out'}
          onClick={() => zoomBy(false)}
        >
          <Icon name="minus" />
        </button>
        <button
          className="tool"
          title={copy?.fit ?? 'Full map'}
          aria-label={copy?.fit ?? 'Full map'}
          onClick={() => {
            setMotion(null);
            gesture.current = null;
            anchor.current = null;
            cameraChoice.current = { view, fit: true };
            const area = { width: size, height: height - controls, top: inset };
            const all = phone && sheet !== 'closed'
              ? readingFit(nodes, selected, area, phone, vertical, sheet, true) : viewport;
            rf?.setViewport(all || viewport, { duration: reducedMotion() ? 0 : 110 });
          }}
        >
          <Icon name="fit" />
        </button>
        <button
          className="tool"
          title={copy?.in ?? 'Zoom in'}
          aria-label={copy?.in ?? 'Zoom in'}
          onClick={() => zoomBy(true)}
        >
          <Icon name="plus" />
        </button>
        <DirectionSwitch className="tool" labels={copy} />
      </div>
    </div>
  );
}
