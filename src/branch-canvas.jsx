import React, { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Handle, MarkerType, Position, ReactFlow } from '@xyflow/react';
import { branchSize, branchWires, crossLine, fillWindow } from './branches.js';
import { articleNames, fitText, headNames } from './card-names.js';
import { Topic } from './canvas.jsx';
import { CardMeta } from './card.jsx';
import { cardDetails, cardTone } from '../core/card-data.mjs';
import { cardMark } from '../core/goals.mjs';
import { roles, states, label, no, provenance, review } from './document-labels.js';
import { Icon } from './document-icon.jsx';

const controls = 42;
const distant = 0.42; // Below this scale a card keeps only its name,
const distantPhone = 0.65; // on a phone it needs the room for larger text,
const remote = 0.2; // and here an article keeps only its color.
const readable = 0.8;
const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const Scale = createContext({ scale: 1, far: false });

let ink;
// Card titles use a semibold face. Estimate the width where there is no canvas.
function widthOf(word, font) {
  ink ??= document.createElement('canvas').getContext?.('2d') || false;
  if (!ink) return word.length * .6;
  ink.font = '600 100px ' + font;
  return ink.measureText(word).width / 100;
}

// A card of the contents. From afar only its name remains, as large as the
// card allows, and names of one level share a size.
function Head({ data }) {
  const { scale, far } = useContext(Scale);
  const { n, details, count, chosen, related, width, height, title, path, pathCount, warning, sizes } = data;
  const shown = count ? details.state : n.state, status = label(states, shown);
  const size = far ? sizes(scale) : Math.min(data.root ? 44 : 34, data.near);
  const lines = Math.max(1, Math.floor((height - (far ? 16 : 58)) / (size * 1.16)));
  return (
    <div className={['item mapCard branchHead', chosen ? 'chosen' : related && 'related', warning && 'fresh'].filter(Boolean).join(' ')}
      style={{ width, height }} data-doc={n.id} data-kind={n.kind} data-path={path} data-tone={cardTone(shown, warning)}>
      <Handle type="target" position={Position.Top} isConnectable={false} />
      {!far && <CardMeta kind={n.kind} bundle={count > 0} number={count ? '' : no(n)}
        label={count ? <>{count + 1}<span className="countUnit"> articles</span></> : label(roles, n.kind)}
        state={shown} warning={!count && warning}
        status={count && shown && shown !== 'done' ? status + ' · ' + details.total : status} />}
      <div className="short" style={{ fontSize: size, WebkitLineClamp: lines }}>{far ? title : n.short || n.title}</div>
      {pathCount > 0 && count > 0 && <span className="memberAmount">{pathCount}</span>}
      <Handle type="source" position={Position.Bottom} isConnectable={false} />
    </div>
  );
}

function Line({ markerEnd, style, data }) {
  return (
    <>
      <path className="react-flow__edge-path" d={data.line} data-path={data.path} data-branch={data.wire.tree || undefined}
        data-line={data.wire.a + ' ' + data.wire.b} fill="none" markerEnd={markerEnd} style={style} />
      {data.wire.raw.length > 0 && <path className="connectionHit" d={data.line} fill="none" stroke="transparent"
        strokeWidth={18} vectorEffect="non-scaling-stroke" />}
    </>
  );
}
const nodeTypes = { topic: Topic, head: Head }, edgeTypes = { branch: Line };

// The whole map of a base with topics, always open. From afar the articles
// turn into strips in the color of their state. A press on a small card brings
// it closer, and a press on a readable one opens the article.
export function BranchCanvas({ slice, by, view, selected, jump, choose, onCounter, highlight, marks, navigation, inspect, readCamera, phone = false, sheet = 'closed' }) {
  const tree = slice.branches;
  const host = useRef(null);
  const [rf, connect] = useState(null);
  const [measured, measure] = useState(null);
  const area = measured ?? { width: 700, height: 500 };
  const [zoomed, setScale] = useState(null);
  const [pointed, point] = useState(null);
  const over = by.has(pointed) ? pointed : null;
  const first = useRef(selected);
  const own = selected !== first.current ? selected : null;
  const moved = useRef(false);
  const top = phone ? controls : 0, bottom = phone ? (sheet === 'peek' ? area.height * .45 : 0) : controls;
  const room = { width: area.width, height: Math.max(80, area.height - top - bottom) };

  // The window shapes the map only while all of it is in sight. An article that
  // opens beside a card must not move the cards around it.
  const [frame, setFrame] = useState(null);
  const { width: across, height: down } = frame ?? room;
  const map = useMemo(() => fillWindow(tree, { width: across - 24, height: down - 24 },
    (id) => cardMark(marks, [id]) ? 34 : 0), [tree, marks, across, down]);
  const wires = useMemo(() => branchWires(tree, slice.graph), [tree, slice]);
  // The first drawing can come before the font. Fit the names again once it is here.
  const [drawn, setDrawn] = useState(false);
  useEffect(() => {
    let live = true;
    const text = [...new Set(slice.docs.map((d) => d.short || d.title).join(''))].join('');
    document.fonts?.load('600 16px ' + (getComputedStyle(host.current).fontFamily || 'sans-serif'), text)
      .then(() => { if (live) setDrawn(true); }, () => {});
    return () => { live = false; };
  }, [slice]);
  const nodes = useMemo(() => {
    const groups = new Map([...tree.heads].map((id) => [id, tree.below(id)]).filter(([id, below]) => below.length && id !== tree.root));
    const sources = (n) => slice.sources.get(n.id).size;
    const heads = cardDetails({ ns: [...tree.heads].map((id) => ({ id })), groups }, slice.graph, by, sources, review);
    const pages = cardDetails({ ns: slice.docs, groups: new Map() }, slice.graph, by, sources, review);
    const family = getComputedStyle(host.current ?? document.body).fontFamily || 'sans-serif';
    const known = new Map(), size = (word) => known.get(word) ?? (known.set(word, widthOf(word, family)), known.get(word));
    // Names of one row share a size. A longer name gets smaller to stay whole,
    // and ends with an ellipsis only when it would become too small to read.
    const rows = new Map();
    for (const id of tree.heads) {
      const n = by.get(id), c = map.cells.get(id), text = n.short || n.title;
      const title = n.kind === 'goal' ? label(roles, n.kind) : text.split(' · ')[0];
      const near = fitText(text, c.width - 40, c.height - 62, 60, size);
      rows.set(c.level, [...(rows.get(c.level) ?? []), { id, title, near, name: title, width: c.width - 42, height: c.height - 28 }]);
    }
    const info = new Map([...rows.values()].flatMap((row) => {
      const sizes = headNames(row, size);
      return row.map(({ id, title, near }, i) => [id, { title, near, sizes: sizes[i] }]);
    }));
    return slice.docs.map((doc) => {
      const { x, y, width, height } = map.cells.get(doc.id), head = tree.heads.has(doc.id);
      const members = groups.get(doc.id) ?? [];
      const mark = cardMark(marks, [doc.id]);
      const warning = review(doc) || (members.some((m) => review(by.get(m))) ? 'This group needs review' : '');
      return {
        id: doc.id, type: head ? 'head' : 'topic', position: { x, y }, width, height,
        handles: [
          { type: 'target', position: Position.Top, x: width / 2, y: 0 },
          { type: 'source', position: Position.Bottom, x: width / 2, y: height },
        ],
        ariaRole: 'button',
        ariaLabel: [doc.title, label(roles, doc.kind), provenance(doc), members.length ? members.length + ' members' : '',
          label(states, doc.state), warning].filter(Boolean).join(' · '),
        data: {
          n: doc, warning, vertical: true, h: height, width, height, onCounter, root: doc.id === tree.root,
          details: (head ? heads : pages).get(doc.id), count: head ? members.length : 0, ...info.get(doc.id),
          mark, nameFit: head ? undefined : fitText(doc.short || doc.title, width - (mark ? 78 : 28), height - 8, 42, size),
        },
      };
    });
  }, [tree, map, slice, by, marks, onCounter, drawn]);

  const names = useMemo(() => articleNames(nodes.flatMap((n) => n.data.nameFit ?? []), branchSize.page.height - 8), [nodes]);

  const lit = highlight?.marked;
  const edges = useMemo(() => {
    const names = new Map(slice.docs.map((d) => [d.id, d.short || d.title]));
    return wires.flatMap((wire, i) => {
      const near = (id) => id && (wire.a === id || wire.b === id);
      const path = highlight && wire.raw.some((i) => highlight.sources.has(i));
      if (!wire.tree && !path && !near(over) && !near(own)) return [];
      const hot = path || (!wire.tree && (near(over) || near(own)));
      const color = path ? 'var(--trail)' : hot ? 'var(--accent-mm)' : 'var(--edge-mm)';
      return [{
        id: 'wire-' + i, source: wire.a, target: wire.b, type: 'branch', focusable: wire.raw.length > 0, zIndex: hot ? 2 : 0,
        ariaRole: 'button', ariaLabel: 'Explain connection between ' + names.get(wire.a) + ' and ' + names.get(wire.b),
        data: { wire, path: highlight ? (path ? 'lit' : 'context') : undefined,
          line: wire.tree ? map.lines.get(wire.b) : crossLine(map.cells.get(wire.a), map.cells.get(wire.b)) },
        style: { stroke: color, strokeWidth: 'calc(' + (hot ? 2 : 1.15) + 'px / var(--mapScale))' },
        markerEnd: wire.tree || wire.undirected ? undefined : { type: MarkerType.Arrow, color, width: 9, height: 9 },
      }];
    });
  }, [wires, map, slice, highlight, over, own]);
  const cards = useMemo(() => {
    const id = over ?? own, linked = new Set();
    if (id) for (const e of edges) if (!e.data.wire.tree && (e.source === id || e.target === id)) linked.add(e.source).add(e.target);
    return nodes.map((node) => {
      const branch = lit && tree.heads.has(node.id) ? tree.below(node.id).filter((k) => lit.has(k)).length : 0;
      return { ...node, data: { ...node.data, chosen: node.id === selected, related: linked.has(node.id),
        path: lit ? (lit.has(node.id) ? 'lit' : branch ? undefined : 'context') : undefined, pathCount: branch } };
    });
  }, [nodes, edges, selected, over, own, lit, tree]);

  const whole = () => {
    const zoom = Math.min(readable, (room.width - 24) / map.width, (room.height - 24) / map.height);
    // A short map stands in the middle. A map that fills the width starts at the top.
    return { zoom, x: (area.width - map.width * zoom) / 2, y: top + Math.min(40, (room.height - map.height * zoom) / 2) };
  };
  function closeTo(id) {
    const c = map.cells.get(id);
    if (!tree.heads.has(id)) {
      const zoom = Math.min(1, (room.width - 24) / c.width, readable);
      return { zoom, x: area.width / 2 - (c.x + c.width / 2) * zoom, y: top + room.height / 2 - (c.y + c.height / 2) * zoom };
    }
    if (id === tree.root) return whole();
    const zoom = Math.min(readable, (room.width - 32) / c.width);
    return { zoom, x: area.width / 2 - (c.x + c.width / 2) * zoom, y: top + 16 - c.y * zoom };
  }
  function move(camera, manual = true, duration = reducedMotion() ? 0 : 280) {
    moved.current = manual;
    if (!manual && (frame?.width !== room.width || frame.height !== room.height)) setFrame(room);
    rf?.setViewport(camera, { duration });
    setScale(camera.zoom);
  }
  // Move only when the card is out of sight or too small to read.
  function show(id) {
    const v = rf?.getViewport(), c = map.cells.get(id);
    if (!v || !c) return;
    const x = v.x + c.x * v.zoom, y = v.y + c.y * v.zoom;
    if (v.zoom >= distant && x >= 0 && y >= top && x + c.width * v.zoom <= area.width && y + c.height * v.zoom <= top + room.height) return;
    move(closeTo(id));
  }
  function activate(id) {
    const v = rf?.getViewport();
    if (!v || v.zoom >= distant) return jump(id);
    // A wide branch can stay small even when it fills the window.
    const next = closeTo(id);
    if (id !== tree.root && v.zoom >= next.zoom * .95) return jump(id);
    choose(id);
    move(next, id !== tree.root);
  }

  useLayoutEffect(() => {
    const read = () => measure({ width: host.current.clientWidth || 700, height: host.current.clientHeight || 500 });
    const watch = new ResizeObserver(read);
    watch.observe(host.current);
    read();
    return () => watch.disconnect();
  }, []);
  useLayoutEffect(() => {
    readCamera.current = () => null;
    return () => { readCamera.current = null; };
  }, [readCamera]);

  // Follow the window and live edits. A reader who moved the map keeps the
  // card in the middle of the window where it was.
  const last = useRef(null);
  useLayoutEffect(() => {
    if (!rf) return;
    const old = last.current;
    last.current = { map, ...area };
    if (!old || !moved.current) return move(whole(), false, 0);
    const v = rf.getViewport();
    let { x, y } = v;
    const sees = (c) => c && x + c.x * v.zoom < old.width && x + (c.x + c.width) * v.zoom > 0 && y + c.y * v.zoom < old.height && y + (c.y + c.height) * v.zoom > 0;
    if (old.map !== map) {
      const [cx, cy] = [(old.width / 2 - x) / v.zoom, (old.height / 2 - y) / v.zoom];
      const far = (c) => Math.hypot(c.x + c.width / 2 - cx, c.y + c.height / 2 - cy);
      const [id, c] = [...old.map.cells].filter(([id]) => map.cells.has(id)).reduce((a, b) => far(b[1]) < far(a[1]) ? b : a, [null, { x: Infinity, y: 0, width: 0, height: 0 }]);
      if (id) { x += (c.x - map.cells.get(id).x) * v.zoom; y += (c.y - map.cells.get(id).y) * v.zoom; }
    }
    x += (area.width - old.width) / 2;
    // Keep the card that the reader opened inside a window that got smaller.
    const c = map.cells.get(selected);
    if (sees(old.map.cells.get(selected))) {
      const inside = (at, size, span) => size > span ? at : Math.min(Math.max(at, 12), span - size - 12);
      const [cx, cy] = [x + c.x * v.zoom, y + c.y * v.zoom];
      x += inside(cx, c.width * v.zoom, area.width) - cx;
      y += inside(cy - top, c.height * v.zoom, room.height) + top - cy;
    }
    move({ zoom: v.zoom, x, y }, true, 0);
  }, [rf, map, area.width, area.height, top, bottom]);

  // Closing an article brings an earlier request back. Never follow it twice.
  const seen = useRef(new WeakSet());
  useEffect(() => {
    if (!rf || !navigation || seen.current.has(navigation)) return;
    seen.current.add(navigation);
    const { key, action, document: id } = navigation;
    if (action === 'fit') return move(key ? closeTo(key) : whole(), !!key);
    if (id) show(id);
  }, [rf, navigation]);

  function zoomBy(factor) {
    const v = rf?.getViewport();
    if (!v) return;
    const zoom = Math.min(2, Math.max(.02, v.zoom * factor)), x = area.width / 2, y = top + room.height / 2;
    move({ zoom, x: x - (x - v.x) * zoom / v.zoom, y: y - (y - v.y) * zoom / v.zoom }, true, reducedMotion() ? 0 : 110);
  }
  function keyDown(e) {
    if (e.target.closest('[data-counter]') || (e.key !== 'Enter' && e.key !== ' ')) return;
    const wire = e.target.closest('.react-flow__edge'), card = e.target.closest('.react-flow__node');
    if (!wire && !card) return;
    e.preventDefault();
    if (card) return activate(card.dataset.id);
    const edge = edges.find((edge) => edge.id === wire.dataset.id);
    if (edge) inspect(edge.data.wire, wire);
  }
  const scale = zoomed ?? whole().zoom;
  // Text and lines follow the scale in steps, so a pinch stays smooth.
  const step = Math.pow(1.12, Math.round(Math.log(scale) / Math.log(1.12))), far = step < (phone ? distantPhone : distant);
  const name = names(step);
  const seenAt = useMemo(() => ({ scale: step, far }), [step, far]);
  return (
    <div className="canvasWrap branchWrap" style={{ '--readScale': Math.max(.38, scale), '--mapScale': step,
      '--name': name.size + 'px', '--nameLeast': name.least + 'px', '--nameLines': name.lines }}
      data-far={step < remote ? 'color' : far ? 'name' : undefined} data-highlight={!!highlight || undefined}>
      <div className="diagram" style={{ height: '100%' }} ref={host}
        onFocus={(e) => { if (e.target.matches('.react-flow__node:focus-visible')) point(e.target.dataset.id); }}
        onBlur={() => point(null)}>
        <Scale.Provider value={seenAt}>
          {/* The first drawing already fits the window. */}
          {measured && <ReactFlow nodes={cards} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes}
            minZoom={Math.min(.05, whole().zoom * .7)} maxZoom={2}
            onInit={connect} defaultViewport={whole()}
            onMoveStart={(event) => { if (event) moved.current = true; }}
            onMove={(_, v) => setScale(v.zoom)}
            nodesDraggable={false} nodesConnectable={false} edgesFocusable nodesFocusable elementsSelectable={false}
            zoomOnScroll zoomOnDoubleClick={false} zoomOnPinch panOnDrag preventScrolling
            selectionKeyCode={null} deleteKeyCode={null} panActivationKeyCode={null}
            onNodeClick={(_, node) => activate(node.id)}
            onNodeMouseEnter={(_, node) => point(node.id)}
            onNodeMouseLeave={() => point(null)}
            onEdgeClick={(event, edge) => { if (edge.data.wire.raw.length) inspect(edge.data.wire, event.currentTarget); }}
            onKeyDown={keyDown} aria-label="Topic map" />}
        </Scale.Provider>
      </div>
      <div className="zoomTools" aria-label="Map controls">
        <button className="tool" aria-label="Zoom out" title="Zoom out" onClick={() => zoomBy(1 / 1.4)}><Icon name="minus" /></button>
        <button className="tool" aria-label="Full map" title="Full map" onClick={() => move(whole(), false)}><Icon name="fit" /></button>
        <button className="tool" aria-label="Zoom in" title="Zoom in" onClick={() => zoomBy(1.4)}><Icon name="plus" /></button>
      </div>
    </div>
  );
}
