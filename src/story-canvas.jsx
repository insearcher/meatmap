import React, { createContext, memo, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Background, Handle, MiniMap, Position, ReactFlow, ViewportPortal, useStore } from '@xyflow/react';
import { ChevronRight, CirclePlay, FileText, TriangleAlert, Waypoints } from 'lucide-react';
import { acrossCurve, mainBridges, storyBlocks, storyCard, storyFrame, storyMap, storyPath, storyShapes, storyStep, storyWires } from './stories.js';
import { fitText } from './card-names.js';
import { topicCurve } from './orientation.js';
import { cardMark } from '../core/goals.mjs';
import { kinds, states as stateIcons } from './card.jsx';
import { CardMark } from './goals.jsx';
import { roles, relations, states, label, provenance, review } from './document-labels.js';
import { MapControls, useCamera, useFont, useRoom, widthOf } from './whole-map.jsx';

const { width: W, height: H } = storyCard;
const nearest = .9; // the full map of a small base stays at a readable size,
const least = .05, target = .07; // and a large one on a phone scrolls down instead of shrinking.
const stageOf = (zoom) => zoom < .28 ? 'far' : zoom < nearest ? 'mid' : 'near';
const labeled = .66; // from here the words on the lines are large enough to read.
const order = ['question', 'idea', 'decision', 'task', 'report', 'result', 'synthesis', 'goal', 'topic'];
const marks = { ...stateIcons, active: CirclePlay };
const words = { ...relations, input: relations.uses };
// A plain arrow already says that one article led to the next.
const quiet = new Set(['follows', 'refs', 'section']);
// A finished article needs no mark, and an idea already has the icon of its kind.
export const stateOf = (doc) => Object.hasOwn(marks, doc.state) && doc.state !== 'done' && doc.state !== doc.kind ? doc.state : undefined;
export const nameOf = (doc) => doc.short || doc.title;
export const hovers = globalThis.matchMedia?.('(hover: hover)');
const guide = {
  'node.a11yDescription.default': 'Use the arrow keys to move between cards. Press Enter to open one and Escape to go back.',
  'edge.a11yDescription.default': 'Press Enter to read why these articles are linked.',
};

export function Tile({ kind }) {
  const Kind = Object.hasOwn(kinds, kind) ? kinds[kind] : FileText;
  return <span className="storyTile" data-kind={kind}><Kind aria-hidden="true" /></span>;
}
export function State({ of, children }) {
  if (!of) return null;
  const Mark = marks[of], name = label(states, of);
  return <span className="storyState" data-state={of} title={name}><Mark role="img" aria-label={name} />{children && <span aria-hidden="true">{name}</span>}</span>;
}

// Cards read the highlight from here, so only those that light up are drawn
// again. The rest fade through the style sheet.
export function createLight() {
  let now = {};
  const heard = new Set();
  return {
    get: () => now,
    set(next) { if (next !== now) { now = next; heard.forEach((f) => f()); } },
    subscribe(f) { heard.add(f); return () => heard.delete(f); },
  };
}
export const Light = createContext(createLight());
export function useLight(read) {
  const light = useContext(Light);
  return useSyncExternalStore(light.subscribe, () => read(light.get()));
}

const Card = memo(function Card({ id, data: { doc, state, warning, mark, mid, lines, early } }) {
  const lit = useLight((l) => l.at === id ? 'at' : l.cards?.has(id) ? 'on' : l.more?.cards.has(id) ? 'by' : undefined), chosen = useLight((l) => l.chosen === id);
  return (
    <>
      <Handle type="target" position={Position.Left} isConnectable={false} />
      <div className="storyCard" data-doc={id} data-kind={doc.kind} data-lit={lit} data-chosen={chosen || undefined} style={{ '--mid': mid + 'px' }}>
        <div className="storyMeta"><Tile kind={doc.kind} /><span className="storyKind">{label(roles, doc.kind)}</span>
          {warning && <TriangleAlert className="storyWarning" role="img" aria-label={warning} />}<State of={state}>text</State></div>
        <div className="storyName">{nameOf(doc)}</div>
        {doc.title !== nameOf(doc) && <div className="storyText" data-early={early || undefined} style={{ WebkitLineClamp: early ? Math.min(early, lines) : lines }}>{doc.title}</div>}
      </div>
      {mark && <CardMark mark={mark} />}
      <Handle type="source" position={Position.Right} isConnectable={false} />
    </>
  );
});
const Panel = memo(function Panel({ id, data: { doc, state, head, pad, most } }) {
  const lit = useLight((l) => l.topics?.has(id) ? 'on' : l.homes?.has(id) ? 'in' : undefined);
  return (
    <div className="storyPanel" data-topic={id} data-lit={lit}>
      <span className="storyTitle" style={{ '--most': most + 'px', left: pad, top: head * .86 }}><span>{nameOf(doc)}</span><State of={state} /></span>
    </div>
  );
});
const Area = memo(({ data: { name, head, most } }) =>
  <span className="storyTitle storyArea" style={{ '--most': most + 'px', left: 0, top: head * .8 }}><span>{name}</span></span>);

const back = (x, y, X, Y) => {
  const pull = Math.max(120, Math.abs(X - x) * .3);
  return `M ${x} ${y} C ${x + pull} ${y} ${X - pull} ${Y} ${X} ${Y}`;
};
const Line = memo(function Line({ sourceX: x, sourceY: y, targetX: X, targetY: Y, data: { wire, via = [], undirected, text, across } }) {
  const lit = useLight((l) => l.lines?.has(wire) ? 'on' : l.more?.lines.has(wire) ? 'by' : undefined);
  const path = across ? 'M ' + across.curve[0] + ' C ' + across.curve.slice(1).join(' ') : X < x + 40 && !via.length ? back(x, y, X, Y) : topicCurve(x, y, X, Y, via, false);
  const [lx, ly] = across ? across.word : via.length > 1 ? [(via[0][0] + via[1][0]) / 2, via[0][1]]
    : Math.abs(Y - y) < 24 ? [(x + X) / 2 - 3, Math.min(y, Y) - 10] : [(x + X) / 2, (y + Y) / 2];
  return (
    <g className="storyLine" data-lit={lit} data-across={across ? '' : undefined} data-line={wire.a + ' ' + wire.b}>
      <path className="react-flow__edge-path" d={path} fill="none" markerEnd={undirected ? undefined : `url(#story-${lit === 'on' || across ? 'hot' : 'cold'})`} />
      {text && <text x={lx} y={ly} dy=".35em">{text}</text>}
      <path className="connectionHit" d={path} fill="none" stroke="transparent" strokeWidth={18} vectorEffect="non-scaling-stroke" />
    </g>
  );
});
const nodeTypes = { story: Card, panel: Panel, area: Area }, edgeTypes = { story: Line };
const Arrows = () => (
  <svg className="storyArrows" aria-hidden="true"><defs>{['cold', 'hot'].map((id) => (
    <marker key={id} id={'story-' + id} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto"><path d="M1 1 9 5 1 9z" /></marker>
  ))}</defs></svg>
);

export function Dots() {
  const gap = useStore((s) => 18 * 2 ** Math.max(0, Math.ceil(Math.log2(.75 / s.transform[2]))));
  return <Background gap={gap} size={1.3 * gap / 18} />;
}
// The small map helps only while a part of the full one is out of sight.
function Small({ map }) {
  const whole = useStore((s) => {
    const [x, y, zoom] = s.transform;
    return s.width < 560 || (x > -30 && y > -30 && x + map.width * zoom < s.width + 30 && y + map.height * zoom < s.height + 30);
  });
  return whole ? null : <MiniMap pannable zoomable ariaLabel="Small map" nodeStrokeWidth={0} nodeBorderRadius={30}
    style={{ width: 176, height: Math.min(150, Math.round(176 * map.height / map.width)) }}
    nodeClassName={(n) => 'storyMini' + (n.type === 'story' ? ' storyKind-' + n.data.doc.kind : n.type === 'panel' ? ' storyMiniPanel' : ' storyMiniArea')} />;
}
// The number of links between topics. A line gets thicker with it.
export function Bridges({ map, list }) {
  const zoom = useStore((s) => Math.round(Math.log2(s.transform[2]) * 4) / 4), px = 1 / 2 ** zoom;
  const mid = (id) => { const c = map.cells.get(id); return [c.x + c.width / 2, c.y + c.height / 2]; };
  return (
    <ViewportPortal><svg className="storyBridges" width="1" height="1" aria-hidden="true">
      {[...list].sort((p, q) => p[2] - q[2]).map(([a, b, n]) => {
        const [x, y] = mid(a), [X, Y] = mid(b), bx = (x + X) / 2 + (Y - y) * .12, by = (y + Y) / 2 - (X - x) * .12;
        const tx = (x + 2 * bx + X) / 4, ty = (y + 2 * by + Y) / 4;
        return (
          <g key={a + ' ' + b}><path d={`M ${x} ${y} Q ${bx} ${by} ${X} ${Y}`} strokeWidth={(.6 + Math.sqrt(n) * .85) * px} opacity={Math.min(.8, .3 + n * .045)} />
            <circle cx={tx} cy={ty} r={9 * px} /><text x={tx} y={ty} fontSize={11 * px} dy=".35em">{n}</text></g>
        );
      })}
    </svg></ViewportPortal>
  );
}
// From afar a card has no name, so the pointer shows it. Closer the card has no
// room for its question yet.
function Tip({ doc, cell }) {
  const [tx, ty, zoom] = useStore((s) => s.transform), room = useStore((s) => s.width);
  if (stageOf(zoom) === 'near') return null;
  const name = zoom < .4 ? nameOf(doc) : doc.title;
  const left = Math.max(130, Math.min(room - 130, (cell.x + W / 2) * zoom + tx)), top = cell.y * zoom + ty, below = top < 70, state = stateOf(doc);
  return (
    <div className="storyTip storyFloat" style={{ left, top: below ? top + H * zoom + 8 : top - 8, transform: `translate(-50%,${below ? 0 : -100}%)` }}>
      <b>{name}</b><span>{label(roles, doc.kind)}{state ? ' · ' + label(states, state) : ''}</span>
    </div>
  );
}

// Names in the legend give way to icons, one group after another, until it fits.
// In a narrow window the states take a line of their own, and on a phone the
// first page and the pages without a role step aside.
export function Filters({ docs, blocks, filter, pick, bridges, toggle, room }) {
  const bar = useRef(null);
  useLayoutEffect(() => {
    const el = bar.current;
    for (let n = 0; n < 6; n++) {
      el.dataset.tight = n;
      if (n < 4 ? el.scrollWidth <= el.clientWidth : el.clientHeight < el.firstElementChild?.offsetHeight * 2.7) break;
    }
    // The goals and the zoom buttons stand below the legend.
    el.closest('.outlineCanvas')?.style.setProperty('--legend', el.offsetHeight + 'px');
  }, [room, docs, blocks]);
  const cards = blocks.blocks.flatMap((b) => b.cards).map((id) => docs.get(id)), topics = blocks.blocks.map((b) => docs.get(b.id));
  const count = (list, read) => list.reduce((m, d) => { const k = read(d); return k ? m.set(k, (m.get(k) ?? 0) + 1) : m; }, new Map());
  const byKind = count(cards, (d) => d.kind), byState = count([...cards, ...topics], stateOf);
  const place = (k) => order.includes(k) ? order.indexOf(k) : order.length;
  const button = (key, value, name, icon, n) => (
    <button key={value} type="button" data-group={key} data-value={value} title={name} aria-label={name + ' · ' + n} aria-pressed={filter?.[1] === value}
      onClick={() => pick(filter?.[1] === value ? null : [key, value])}>{icon}<span className="storyWord">{name}</span><i>{n}</i></button>
  );
  return (
    <div className="storyBar" ref={bar} role="toolbar" aria-label="Highlight articles">
      {[...byKind].sort((a, b) => place(a[0]) - place(b[0])).map(([k, n]) => button('kind', k, label(roles, k), <Tile kind={k} />, n))}
      {byState.size > 0 && <hr />}
      {Object.keys(marks).filter((k) => byState.has(k)).map((k) => { const Mark = marks[k]; return button('state', k, label(states, k), <Mark data-state={k} aria-hidden="true" />, byState.get(k)); })}
      {bridges != null && <button type="button" className="storyLinks" aria-pressed={bridges} title="Links between topics" onClick={toggle}>
        <Waypoints aria-hidden="true" /><span className="storyWord">Links<span> between topics</span></span></button>}
    </div>
  );
}

// A side panel slides for a moment. Topics take new places once it stops.
function useSettled(frame, ready) {
  const [held, hold] = useState(null);
  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => hold(frame), 150);
    return () => clearTimeout(timer);
  }, [ready, frame.width, frame.height]);
  return held ?? frame;
}
const blank = { cells: new Map(), lines: [], panels: [], titles: [], frame: storyFrame(1), width: 1, height: 1 };

// The full map of a base as stories. A topic is a panel, and an article stands
// to the right of what led to it. From afar articles are tiles in the color of
// their role, closer they get names, and up close the text of their question.
// `calm` turns off the path of the opened article after the reader clears it.
export function StoryCanvas({ slice, by, selected, jump, choose, highlight, marks: goalMarks, navigation, inspect, readCamera, unlight, phone = false, sheet = 'closed', calm = false }) {
  const tree = slice.branches;
  const [rf, connect] = useState(null);
  const [light] = useState(createLight);
  const [pointed, point] = useState(null);
  const [aimed, aim] = useState(null);
  const [filter, setFilter] = useState(null);
  const [bridges, setBridges] = useState(false);
  // The article whose path is lit, and the topic in the trail above the map.
  const [seen, setSeen] = useState(selected);
  const [at, setAt] = useState(null);
  const [here, setHere] = useState(null);
  // The only card or topic that the Tab key reaches. The arrow keys move it.
  const [cursor, setCursor] = useState(null);
  const wanted = useRef(null);
  const space = useRoom(phone, sheet), { host, area, top, room } = space;
  const { width: across, height: down } = useSettled(space.frame, space.measured), ready = !!space.measured;
  const drawn = useFont(host, slice.docs);

  const story = useMemo(() => {
    const blocks = storyBlocks(tree), wires = storyWires(blocks, slice.graph);
    return { blocks, wires, shapes: storyShapes(blocks, wires, slice.docs), panels: new Map(blocks.blocks.map((b) => [b.id, b])), areas: new Map(blocks.areas.map((a) => [a.id, a])) };
  }, [tree, slice]);
  const isCard = (id) => story.wires.home.has(id);
  const placeOf = (id) => story.wires.home.get(id) ?? (id === tree.root ? null : story.panels.has(id) || !story.areas.has(id) ? id : 'area ' + id);
  if (seen !== selected) {
    setSeen(selected);
    setAt(isCard(selected) ? selected : null);
    setHere(placeOf(selected));
  }
  // The pressed button always tells what is lit. A question chosen later wins.
  if (highlight && filter) setFilter(null);
  const ink = useMemo(() => {
    const family = getComputedStyle(host.current ?? document.body).fontFamily || 'sans-serif', known = new Map();
    return (weight) => (word) => { const key = weight + word; return known.get(key) ?? (known.set(key, widthOf(word, family, weight)), known.get(key)); };
  }, [drawn]);
  const kept = useRef(null);
  const map = useMemo(() => {
    if (!ready) return blank;
    const bold = ink(650), names = (id) => bold(nameOf(by.get(id))) + (stateOf(by.get(id)) ? 1.3 : 0) + .1;
    const window = { width: across - 24, height: down - 24 }, fit = (m, h = window.height) => Math.min(nearest, window.width / m.width, h / m.height);
    let next = storyMap(story.shapes, names, window, nearest), height = window.height;
    if (fit(next) < least) while (fit(next, height) < target && height < window.height * 6) next = storyMap(story.shapes, names, { ...window, height: height *= 1.35 }, nearest);
    // A small change of the window keeps every topic in its place.
    const old = kept.current;
    if (old?.story === story && old.ink === ink && fit(old.map) * 1.1 > fit(next) && height === window.height) return old.map;
    kept.current = { story, ink, map: next };
    return next;
  }, [story, ink, by, across, down, ready]);

  const nodes = useMemo(() => {
    if (map === blank) return [];
    const bold = ink(600), cards = [...story.wires.home.keys()];
    // Names share a size on the middle scale. Only the few that would not fit get smaller.
    const fits = new Map(cards.map((id) => [id, fitText(nameOf(by.get(id)), W - 32, H - 64, 26, bold)]));
    const usual = [...fits.values()].sort((a, b) => a - b)[Math.floor(fits.size * .06)];
    const box = (id, type, c, zIndex, data, name) => ({ id, type, position: { x: c.x, y: c.y }, width: c.width, height: c.height, zIndex, data, ariaRole: 'button', ariaLabel: name });
    return [
      ...map.titles.map((t) => ({ ...box('area ' + t.id, 'area', { ...t, height: map.frame.areaHead }, -2,
        { name: nameOf(by.get(t.id)), head: map.frame.areaHead, most: map.frame.areaName }), focusable: false })),
      ...map.panels.map((p) => {
        const doc = by.get(p.id), state = stateOf(doc), n = story.panels.get(p.id).cards.length;
        return box(p.id, 'panel', p, -1, { doc, state, head: map.frame.head, pad: map.frame.pad, most: map.frame.name },
          [doc.title, 'Topic', n + (n === 1 ? ' article' : ' articles'), state && label(states, state)].filter(Boolean).join(' · '));
      }),
      ...cards.map((id) => {
        const doc = by.get(id), state = stateOf(doc), warning = review(doc);
        return { ...box(id, 'story', map.cells.get(id), 1, { doc, state, warning, mark: cardMark(goalMarks, [id]), mid: Math.min(usual, fits.get(id)),
          lines: fitText(nameOf(doc), W - 26, 36, 14, bold) > 13.9 ? 3 : 2,
          // The question shows up as soon as the name leaves room for it.
          early: fitText(nameOf(doc), W - 26, 24, 20, bold) > 19.9 ? 3 : fitText(nameOf(doc), W - 26, 48, 20, bold) > 19.9 ? 2 : 0 },
        [doc.title, label(roles, doc.kind), provenance(doc), label(states, doc.state), warning].filter(Boolean).join(' · ')),
        handles: [{ type: 'target', position: Position.Left, x: 0, y: H / 2 }, { type: 'source', position: Position.Right, x: W, y: H / 2 }] };
      }),
    ];
  }, [map, story, ink, by, goalMarks]);

  // What is lit: a question or a goal, the opened article, the card under the
  // pointer, the chosen kind or state, and the topic under the pointer.
  const opened = calm ? null : at, follow = filter ? null : opened ?? pointed;
  const pairs = story.wires.bridges;
  const lit = useMemo(() => {
    const { home, inside, across } = story.wires, homes = (cards) => new Set([...cards].map((id) => home.get(id)));
    if (highlight) {
      const cards = new Set(highlight.marked.keys()), on = (wire) => wire.raw.some((i) => highlight.sources.has(i));
      return { at: opened, cards, topics: cards, homes: homes(cards), lines: new Set([...inside, ...across].filter(on)) };
    }
    if (follow) return { at: follow, ...storyPath(follow, story.wires) };
    if (filter) {
      const [key, value] = filter, same = ([id]) => (key === 'kind' ? by.get(id).kind : stateOf(by.get(id))) === value;
      const cards = new Set([...home].filter(same).map(([id]) => id));
      return { at: opened, cards, homes: homes(cards), topics: key === 'state' ? new Set([...story.panels].filter(same).map(([id]) => id)) : undefined, mark: key === 'state' };
    }
    if (aimed) {
      const near = new Set([aimed, ...pairs.filter((p) => p[0] === aimed || p[1] === aimed).flatMap((p) => p.slice(0, 2))]);
      return { cards: new Set([...home].filter(([, topic]) => near.has(topic)).map(([id]) => id)), lines: new Set(inside.filter((w) => near.has(home.get(w.a)))) };
    }
    return null;
  }, [highlight, opened, follow, filter, aimed, story, by]);
  useLayoutEffect(() => light.set({ chosen: selected, ...lit }), [light, lit, selected]);
  const later = useRef(0);
  // The pointer has to stop for a moment, so a sweep across the map stays calm.
  function hover(card, topic) {
    clearTimeout(later.current);
    later.current = setTimeout(() => { point(card); aim(topic); }, 90);
  }
  useEffect(() => () => clearTimeout(later.current), []);
  // An article without links has no path, so the rest of the map stays bright.
  // The pointer alone never dims the map, or it would blink with every move.
  const faded = lit && (highlight || filter || opened) && !(opened && !highlight && !filter && lit.cards.size === 1);

  const edge = useMemo(() => {
    const said = (wire) => [...new Set(wire.raw.map((i) => slice.graph[i].rel).filter((rel) => !quiet.has(rel)))].map((rel) => label(words, rel)).join(' · ');
    return (wire, extra) => ({
      id: 'line ' + wire.raw[0], source: wire.a, target: wire.b, type: 'story', focusable: false, zIndex: 0, ariaRole: 'button',
      ariaLabel: 'Explain connection between ' + nameOf(by.get(wire.a)) + ' and ' + nameOf(by.get(wire.b)), data: { wire, text: said(wire), ...extra },
    });
  }, [slice, by]);
  const inside = useMemo(() => map.lines.map(({ wire, via, undirected }) => edge(wire, { via, undirected })), [map, edge]);
  const edges = useMemo(() => {
    const out = story.wires.across.filter((wire) => follow ? wire.a === follow || wire.b === follow : highlight && lit.lines.has(wire));
    // Lines run below the cards, so a press on a card always reaches it. The
    // word stands next to the card that the reader looks at.
    const long = out.map((wire) => {
      const curve = acrossCurve(map.cells.get(wire.a), map.cells.get(wire.b)), t = wire.b === follow ? .86 : .14, s = 1 - t;
      return edge(wire, { across: { curve, word: [0, 1].map((i) => s ** 3 * curve[0][i] + 3 * s * s * t * curve[1][i] + 3 * s * t * t * curve[2][i] + t ** 3 * curve[3][i]) } });
    });
    // The Tab key visits the lines of the opened article only.
    return opened || long.length ? [...inside, ...long].map((e) => opened && (e.source === opened || e.target === opened) ? { ...e, focusable: true } : e) : inside;
  }, [inside, map, story, follow, opened, highlight, lit, edge]);

  const whole = () => {
    const wide = (room.width - 24) / map.width, high = (room.height - 24) / map.height, zoom = Math.min(nearest, wide, high < least ? Math.max(high, target) : high);
    return { zoom, x: Math.max(12, (area.width - map.width * zoom) / 2), y: top + Math.max(12, (room.height - map.height * zoom) / 2) };
  };
  const narrow = room.width < 560;
  function closeTo(id) {
    const c = id.startsWith('area ') ? map.titles.find((t) => 'area ' + t.id === id) : map.cells.get(id), mid = top + room.height / 2;
    if (!c || id === tree.root) return whole();
    if (isCard(id)) {
      const zoom = Math.min(1, Math.max(rf?.getViewport().zoom ?? 0, narrow ? .6 : .75), (room.width - 24) / W);
      return { zoom, x: area.width / 2 - (c.x + W / 2) * zoom, y: mid - (c.y + H / 2) * zoom };
    }
    // The space above the name is empty at this scale. Leave most of it out.
    const cut = story.panels.has(id) ? Math.max(0, map.frame.head - 110) : 0, height = c.height - cut, y = c.y + cut;
    const fit = Math.min(.9, (room.width - 40) / c.width, (area.height - top - 90) / height), zoom = story.panels.has(id) ? Math.max(fit, narrow ? .6 : .4) : fit;
    // A long story does not fit with its names. Show where it starts.
    return { zoom, x: Math.max(20, (area.width - c.width * zoom) / 2) - c.x * zoom, y: Math.max(top + 50, top + (area.height - top - height * zoom) / 2) - y * zoom };
  }
  const { scale, move, fly, zoomBy, follow: moves } = useCamera({ rf, space, map, whole, closeTo, distant: .28, selected, navigation, readCamera });
  const stage = stageOf(scale);

  const tab = map.cells.has(cursor) ? cursor : at ?? (story.panels.has(here) ? here : map.panels[0]?.id);
  const reachable = useMemo(() => nodes.map((n) => n.id === tab ? { ...n, focusable: true } : n), [nodes, tab]);
  function step(id) { wanted.current = id; setCursor(id); }
  useEffect(() => {
    if (!wanted.current) return;
    // The map draws the new card after this effect.
    const frame = requestAnimationFrame(() => {
      host.current?.querySelector('.react-flow__node[data-id="' + CSS.escape(wanted.current) + '"]')?.focus({ preventScroll: true });
      wanted.current = null;
    });
    return () => cancelAnimationFrame(frame);
  }, [cursor]);

  const rest = () => { clearTimeout(later.current); setAt(null); point(null); aim(null); };
  function full() { rest(); setHere(null); move(whole(), false); }
  function visit(id) { rest(); setHere(id); fly(id, 450); }
  function activate(id) {
    if (id.startsWith('area ')) return visit(id);
    if (!isCard(id)) {
      // The first press on a topic brings it closer, and the next one opens its page.
      if (stage !== 'far' && here === id) return jump(id);
      choose(id);
      return visit(id);
    }
    clearTimeout(later.current);
    point(null);
    setAt(id);
    setHere(placeOf(id));
    if (stage === 'far') fly(id, 450);
    jump(id);
  }
  function press(event, node) {
    setCursor(node.id);
    // From afar a card is smaller than a finger. Bring that place closer first.
    if (stage === 'far' && isCard(node.id) && (phone || event.nativeEvent?.pointerType === 'touch')) {
      rest();
      setHere(placeOf(node.id));
      return fly(node.id, 450);
    }
    // A press beside the name of an open topic only clears the highlight.
    if (node.type !== 'story' && stage !== 'far' && !event.target.closest('.storyTitle > span')) return rest();
    activate(node.id);
  }
  // A line can cross the name of a topic. The name gets the press.
  function pressLine(event, { data }) {
    const name = document.elementsFromPoint(event.clientX, event.clientY).find((el) => el.closest('.storyPanel .storyTitle > span'));
    if (name) return activate(name.closest('.react-flow__node').dataset.id);
    inspect(data.wire, event.currentTarget);
  }
  const cardsOf = (topic) => new Map(story.panels.get(topic).cards.map((id) => [id, map.cells.get(id)]));
  function keyDown(e) {
    const wire = e.target.closest('.react-flow__edge'), id = e.target.closest('.react-flow__node')?.dataset.id;
    if (e.key === 'Escape') {
      // One step back: from a card to its topic, then to the full map.
      if (id && isCard(id)) { rest(); return step(placeOf(id)); }
      setFilter(null);
      setBridges(false);
      return id ? full() : rest();
    }
    if (id && e.key.startsWith('Arrow')) {
      e.preventDefault();
      const next = storyStep(id, e.key, isCard(id) ? cardsOf(placeOf(id)) : new Map(map.panels.map((p) => [p.id, p])));
      return next && step(next);
    }
    if ((e.key !== 'Enter' && e.key !== ' ') || (!wire && !id)) return;
    e.preventDefault();
    if (id && !isCard(id)) {
      visit(id);
      return step([...cardsOf(id)].sort(([, a], [, b]) => a.x - b.x || a.y - b.y)[0][0]);
    }
    if (id) return activate(id);
    const found = edges.find((edge) => edge.id === wire.dataset.id);
    if (found) inspect(found.data.wire, wire);
  }
  // Names and lines follow the scale in steps, so a pinch stays smooth.
  const size = Math.pow(1.06, Math.round(Math.log(scale) / Math.log(1.06)));
  const trail = [];
  for (let id = here?.replace(/^area /, ''); id && id !== tree.root; id = tree.parents.get(id)) trail.unshift(id);
  const shown = follow || highlight ? [] : aimed ? pairs.filter((p) => p[0] === aimed || p[1] === aimed) : bridges ? mainBridges(pairs) : [];
  const tip = pointed && (!phone || hovers?.matches) && by.get(pointed);
  return (
    <div className="canvasWrap storyWrap" style={{ '--mapScale': size }} data-stage={stage} data-words={scale >= labeled ? '' : undefined} data-light={faded ? (lit.mark ? 'mark' : 'path') : undefined}
      data-dim={faded && lit.homes ? '' : undefined} data-highlight={!!highlight || undefined}>
      <Filters docs={by} blocks={story.blocks} room={area.width} filter={filter} pick={(next) => { rest(); setBridges(false); unlight?.(); setFilter(next); }}
        bridges={pairs.length ? bridges : null} toggle={() => { rest(); setFilter(null); if (!bridges) full(); setBridges(!bridges); }} />
      <div className="diagram" ref={host}
        onFocus={(e) => { if (e.target.matches('.react-flow__node-story:focus-visible')) point(e.target.dataset.id); }}
        onBlur={() => point(null)}>
        <Light.Provider value={light}>
          {/* The first drawing already fits the window. */}
          {space.measured && <ReactFlow nodes={reachable} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes}
            minZoom={Math.min(.05, whole().zoom * .7)} maxZoom={2}
            onInit={connect} defaultViewport={whole()}
            {...moves}
            nodesDraggable={false} nodesConnectable={false} edgesFocusable={false} nodesFocusable={false} elementsSelectable={false} ariaLabelConfig={guide}
            zoomOnScroll zoomOnDoubleClick={false} zoomOnPinch panOnDrag preventScrolling
            selectionKeyCode={null} deleteKeyCode={null} panActivationKeyCode={null}
            onNodeClick={press} onPaneClick={rest}
            onNodeMouseMove={(e, node) => {
              if (node.type === 'story') hover(node.id, null);
              else hover(null, stage === 'far' && node.type === 'panel' && e.target.closest('.storyTitle > span') ? node.id : null);
            }}
            onNodeMouseLeave={() => hover(null, null)}
            onEdgeClick={pressLine}
            onKeyDown={keyDown} aria-label="Story map">
            <Dots /><Arrows /><Small map={map} />
            {shown.length > 0 && <Bridges map={map} list={shown} />}
            {tip && <Tip doc={tip} cell={map.cells.get(pointed)} />}
          </ReactFlow>}
        </Light.Provider>
        {trail.length > 0 && !phone && <nav className="storyTrail storyFloat" aria-label="Place on the map">
          <button type="button" onClick={full}>Full map</button>
          {trail.map((id, i) => <React.Fragment key={id}><ChevronRight aria-hidden="true" />
            <button type="button" onClick={() => visit(i === trail.length - 1 ? here : story.areas.has(id) ? 'area ' + id : id)}>
              {i === trail.length - 1 ? <b>{nameOf(by.get(id))}</b> : nameOf(by.get(id))}</button></React.Fragment>)}
          {story.panels.has(here) && <><hr /><button type="button" onClick={() => jump(here)}>About this topic</button></>}
        </nav>}
      </div>
      <MapControls zoomBy={zoomBy} full={full} />
    </div>
  );
}
