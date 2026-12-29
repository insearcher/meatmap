import React, { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ReactFlow, ViewportPortal, useStore } from '@xyflow/react';
import { ChevronRight } from 'lucide-react';
import { Bridges, Dots, Filters, Light, State, Tile, createLight, hovers, nameOf, stateOf, useLight } from './story-canvas.jsx';
import { mainBridges, storyBlocks, storyPath, storyStep, storyWires } from './stories.js';
import { starLine, starMap, starNames, starSize, starTree } from './star.js';
import { roles, states, label, provenance, review } from './document-labels.js';
import { MapControls, useCamera, useFont, useRoom, widthOf } from './whole-map.jsx';

const nearest = .9, D = starSize.dot;
// The size and the longest line of a name on the screen, in pixels.
const type = { root: [16, 170, 650], area: [14, 150, 650], topic: [12.5, 122, 500], dot: [11.5, 118, 500] };
const guide = { 'node.a11yDescription.default': 'Use the arrow keys to move over the map. Press Enter to open an article or to bring a topic closer, and Escape to go back.' };
const weights = { area: 3.6, topic: 2.2, dot: 1.3 };
// Among names that compete for room, open work goes first.
const worth = { question: 5, idea: 5, decision: 4, task: 3, synthesis: 2 };

function wrap(text, size, most, measure, limit = 9) {
  const lines = [''], wide = (s) => measure(s) * size;
  // A short word stays with the next one.
  for (const word of text.replace(/(^| )(\S{1,2}) (?=\S)/g, '$1$2\u00a0').split(' ')) {
    const next = lines.at(-1) ? lines.at(-1) + ' ' + word : word;
    if (lines.at(-1) && wide(next) > most) lines.push(word); else lines[lines.length - 1] = next;
  }
  if (lines.length > limit) { lines.length = limit; lines[limit - 1] += '…'; }
  return { lines, width: Math.max(...lines.map(wide)), height: lines.length * size * 1.2 };
}

const Dot = memo(function Dot({ id, data: { doc, state, name } }) {
  const lit = useLight((l) => l.at === id ? 'at' : l.cards?.has(id) ? 'on' : l.more?.cards.has(id) ? 'by' : undefined);
  const hint = useLight((l) => l.hint?.cards.has(id)), chosen = useLight((l) => l.chosen === id), side = useLight((l) => l.names?.get(id));
  return (
    <div className="starDot" data-doc={id} data-kind={doc.kind} data-state={state} data-lit={lit} data-hint={hint || undefined} data-chosen={chosen || undefined}>
      <span className="starMark"><Tile kind={doc.kind} /></span>
      {side && <span className="starName" data-side={side}>{name.lines.map((line, i) => <span key={i}>{line}</span>)}</span>}
    </div>
  );
});
const Name = memo(function Name({ id, data: { doc, state, name, kind, most } }) {
  const lit = useLight((l) => l.limbs?.has(id) ? 'on' : undefined), hint = useLight((l) => l.hint?.limbs.has(id));
  return (
    <div className="starHead" data-type={kind} data-lit={lit} data-hint={hint || undefined} style={{ '--size': type[kind][0] + 'px', '--most': most + 'px' }}>
      <span>{name.lines.map((line, i) => <span key={i}>{line}</span>)}</span>{doc && <State of={state} />}
    </div>
  );
});
const nodeTypes = { dot: Dot, name: Name }, none = [];

const Limb = memo(function Limb({ id, path, kind }) {
  const lit = useLight((l) => l.limbs?.has(id) ? 'on' : l.more?.limbs?.has(id) ? 'by' : undefined), hint = useLight((l) => l.hint?.limbs.has(id));
  return <path d={path} data-lit={lit} data-hint={hint || undefined} style={{ '--w': weights[kind] + 'px' }} />;
});
// The other links of a story and the links between topics.
const Tie = memo(function Tie({ wire, a, b, across }) {
  const lit = useLight((l) => l.lines?.has(wire) ? 'on' : l.more?.lines.has(wire) ? 'by' : undefined), hint = useLight((l) => l.hint?.lines?.has(wire));
  if (across && lit !== 'on' && !hint) return null;
  const dx = b.x - a.x, dy = b.y - a.y, bend = across ? .16 : .1;
  return <path className="starTie" data-across={across || undefined} data-lit={lit} data-hint={hint || undefined}
    d={`M ${a.x} ${a.y} Q ${(a.x + b.x) / 2 - dy * bend} ${(a.y + b.y) / 2 + dx * bend} ${b.x} ${b.y}`} />;
});
function Tip({ doc, topic, cell }) {
  const [tx, ty, zoom] = useStore((s) => s.transform), room = useStore((s) => s.width);
  const left = Math.max(135, Math.min(room - 135, cell.x * zoom + tx)), top = cell.y * zoom + ty, below = top < 90, gap = Math.max(D * zoom, 13) / 2 + 8, state = stateOf(doc);
  return (
    <div className="storyTip storyFloat" style={{ left, top: below ? top + gap : top - gap, transform: `translate(-50%,${below ? 0 : -100}%)` }}>
      <b>{doc.title}</b><span>{[label(roles, doc.kind), state && label(states, state), topic].filter(Boolean).join(' · ')}</span>
    </div>
  );
}

// The full map of a base as a star. The project stands in the middle. Its parts
// and topics leave in every direction, and articles grow outwards as dots, each
// from the one it relies on. Names of articles show up where there is room.
export function StarCanvas({ slice, by, selected, jump, choose, highlight, navigation, readCamera, unlight, phone = false, sheet = 'closed', calm = false }) {
  const tree = slice.branches;
  const [rf, connect] = useState(null);
  const [light] = useState(createLight);
  const [pointed, point] = useState(null);
  const [over, aim] = useState(null);
  // The branch that the reader pressed stays lit. During the flight the pointer
  // passes over other cards, and they must not take the light.
  const [held, hold] = useState(null);
  const quiet = useRef(0), later = useRef(0);
  // The pointer has to stop for a moment, so a sweep across the map stays calm.
  function hover(card, branch) {
    clearTimeout(later.current);
    later.current = setTimeout(() => { point(card); aim(branch); }, 90);
  }
  useEffect(() => () => clearTimeout(later.current), []);
  const [filter, setFilter] = useState(null);
  const [links, setLinks] = useState(false);
  const [rays, setRays] = useState('topics');
  const [seen, setSeen] = useState(selected);
  const [at, setAt] = useState(null);
  const [here, setHere] = useState(null);
  // The only card that the Tab key reaches. The arrow keys move it.
  const [cursor, setCursor] = useState(null);
  const wanted = useRef(null);
  const space = useRoom(phone, sheet), { host, area, top, room } = space;
  const drawn = useFont(host, slice.docs);

  const story = useMemo(() => {
    const blocks = storyBlocks(tree);
    return { blocks, wires: storyWires(blocks, slice.graph) };
  }, [tree, slice]);
  // Names of the outer articles need some room beside the star.
  const edge = Math.min(100, room.width * .06);
  const stateful = useMemo(() => slice.docs.some((d) => d.id !== tree.root && stateOf(d)), [slice]);
  const star = useMemo(() => starTree(tree, slice.docs, rays === 'states' ? (id) => stateOf(by.get(id)) : null), [tree, slice, by, rays]);
  const below = useMemo(() => {
    const kids = new Map([...star.keys()].map((id) => [id, []]));
    for (const n of star.values()) if (n.parent) kids.get(n.parent).push(n.id);
    const all = (id) => [id, ...kids.get(id).flatMap(all)];
    return all;
  }, [star]);
  const isDot = (id) => star.get(id)?.type === 'dot';
  if (seen !== selected) {
    setSeen(selected);
    setAt(isDot(selected) ? selected : null);
    setHere(isDot(selected) ? headOf(selected) : star.has(selected) && selected !== tree.root ? selected : null);
  }
  function headOf(id) { while (id && isDot(id)) id = star.get(id).parent; return id; }
  if (highlight && filter) setFilter(null);

  const names = useMemo(() => {
    const family = getComputedStyle(host.current ?? document.body).fontFamily || 'sans-serif', known = new Map();
    const measure = (weight) => (s) => { const key = weight + s; return known.get(key) ?? (known.set(key, widthOf(s, family, weight)), known.get(key)); };
    return new Map([...star.values()].map((n) => {
      const [size, most, weight] = type[n.type], doc = by.get(n.doc);
      return [n.id, wrap(doc ? nameOf(doc) : label(states, n.group), size, most, measure(weight), n.type === 'dot' ? 3 : 9)];
    }));
  }, [star, by, drawn]);
  // The star keeps its shape while the window changes a little or an article
  // opens beside it. The camera does the rest.
  const kept = useRef(null);
  const map = useMemo(() => {
    if (!space.measured) return null;
    const ratio = room.width / room.height, old = kept.current;
    if (old?.names === names && old.ratio / ratio < 1.75 && ratio / old.ratio < 1.75) return old.map;
    // Names of many topics need more room than a phone has. Draw the star larger
    // there and let the reader come closer. The project and its parts shrink less.
    const w = room.width - edge * 2, h = room.height - 80;
    const plain = (n) => {
      const { width, height } = names.get(n.id);
      return { width: width + 20 + (stateOf(by.get(n.doc) ?? {}) && n.type !== 'root' ? type[n.type][0] * 1.4 : 0), height: height + 10 };
    };
    const ink = [...star.values()].reduce((sum, n) => { if (n.type === 'dot') return sum; const s = plain(n); return sum + s.width * s.height; }, 0);
    const k = Math.max(1, Math.sqrt(Math.max(star.size * 1700, ink * 3.4) / (w * h)));
    const grown = (n) => n.type === 'topic' ? 1 : Math.max(1, k * .8);
    const pad = (n) => {
      if (n.type === 'dot') return null;
      const { width, height } = plain(n), g = grown(n);
      return { width: width * g, height: height * g };
    };
    const made = starMap(star, pad, { width: w * k, height: h * k });
    // The camera works with boxes, and the drawing with the middles.
    const cells = new Map([...made.cells].map(([id, c]) => {
      const size = pad(star.get(id)), w = size ? size.width / made.zoom : D, h = size ? size.height / made.zoom : D;
      return [id, { x: c.x - w / 2, y: c.y - h / 2, width: w, height: h }];
    }));
    const map = { ...made, spots: made.cells, cells, grown, tight: k > 1.15 };
    kept.current = { names, ratio, map };
    return map;
  }, [star, names, !!space.measured, room.width, room.height]);
  const plan = map ?? { cells: new Map(), spots: new Map(), width: 1, height: 1, zoom: 1 };

  const nodes = useMemo(() => map ? [...star.values()].map((n) => {
    const c = map.cells.get(n.id), doc = by.get(n.doc), state = doc && stateOf(doc), dot = n.type === 'dot';
    return { id: n.id, type: dot ? 'dot' : 'name', position: { x: c.x, y: c.y }, width: c.width, height: c.height, zIndex: dot ? 1 : 2, ariaRole: 'button',
      ariaLabel: [doc?.title ?? label(states, n.group), doc && (dot ? label(roles, doc.kind) : 'Topic'), doc && dot && provenance(doc), state && label(states, state), doc && review(doc)].filter(Boolean).join(' · '),
      data: { doc, state, name: names.get(n.id), kind: n.type, most: type[n.type][0] * map.grown(n) / map.zoom } };
  }) : [], [map, by]);
  const limbs = useMemo(() => map ? [...star.values()].filter((n) => n.parent).map((n) => {
    const p = star.get(n.parent), spot = (id) => map.spots.get(id);
    return <Limb key={n.id} id={n.id} kind={n.type} path={starLine(p.parent && spot(p.parent), spot(p.id), spot(n.id))} />;
  }) : null, [map]);
  const ties = useMemo(() => {
    if (!map) return null;
    const seen = (w) => map.spots.has(w.a) && map.spots.has(w.b), draw = (across) => (w) =>
      <Tie key={w.raw[0]} wire={w} a={map.spots.get(w.a)} b={map.spots.get(w.b)} across={across} />;
    return [...story.wires.inside.filter((w) => seen(w) && star.get(w.b).parent !== w.a).map(draw(false)), ...story.wires.across.filter(seen).map(draw(true))];
  }, [map, story]);

  // A question, the opened article, a kind or a state and the pressed branch
  // light up their part of the map and dim the rest. The pointer only marks its
  // path on top of that, so nothing else on the map changes while it moves.
  const opened = calm ? null : at;
  const roots = (id) => { const out = []; for (; id && star.has(id); id = star.get(id).parent) out.push(id); return out; };
  const lit = useMemo(() => {
    // A branch lights up from the middle to every card that is lit.
    const reach = (cards) => new Set([...cards].flatMap(roots));
    if (highlight) {
      const cards = new Set(highlight.marked.keys()), { inside, across } = story.wires;
      return { at: opened, cards, limbs: reach(cards), lines: new Set([...inside, ...across].filter((w) => w.raw.some((i) => highlight.sources.has(i)))) };
    }
    if (filter) {
      const [key, value] = filter, cards = new Set(slice.docs.filter((d) => star.has(d.id) && (key === 'kind' ? d.kind : stateOf(d)) === value).map((d) => d.id));
      return { at: opened, cards, limbs: reach(cards) };
    }
    if (opened && isDot(opened)) {
      const path = storyPath(opened, story.wires), up = roots(opened), limbs = new Set([...up, ...[...path.cards].filter((id) => path.cards.has(star.get(id)?.parent))]);
      const more = { ...path.more, cards: new Set([...(path.more?.cards ?? []), ...up]), lines: path.more?.lines ?? new Set() };
      more.limbs = new Set([...more.cards].filter((id) => more.cards.has(star.get(id)?.parent) || path.cards.has(star.get(id)?.parent)));
      return { at: opened, cards: path.cards, lines: path.lines, limbs, more };
    }
    if (held && star.has(held)) { const cards = new Set(below(held)); return { cards, limbs: new Set([...cards, ...roots(held)]) }; }
    return null;
  }, [highlight, opened, filter, held, story, star, by]);
  const hint = useMemo(() => {
    if (pointed && isDot(pointed)) {
      const { cards, lines } = storyPath(pointed, story.wires);
      return { cards, lines, limbs: new Set([...roots(pointed), ...[...cards].filter((id) => cards.has(star.get(id)?.parent))]) };
    }
    if (over && star.has(over)) { const cards = new Set(below(over)); return { cards, limbs: new Set([...cards, ...roots(over)]) }; }
    return null;
  }, [pointed, over, story, star]);
  const faded = !!lit;

  const whole = () => {
    const zoom = Math.min(nearest, (room.width - edge * 2) / plan.width, (room.height - 64) / plan.height);
    return { zoom, x: (area.width - plan.width * zoom) / 2, y: top + (room.height - plan.height * zoom) / 2 };
  };
  function closeTo(id) {
    if (!plan.cells.has(id) || id === tree.root) return whole();
    const mid = top + room.height / 2;
    if (isDot(id)) {
      const c = plan.spots.get(id), zoom = Math.max(rf?.getViewport().zoom ?? 0, .85);
      return { zoom, x: area.width / 2 - c.x * zoom, y: mid - c.y * zoom };
    }
    // On a small screen a part of the project shows its topics at a readable size.
    const small = plan.tight && star.get(id).type === 'area';
    const boxes = below(id).filter((k) => !small || !isDot(k)).map((k) => plan.cells.get(k)), l = Math.min(...boxes.map((c) => c.x)), t = Math.min(...boxes.map((c) => c.y));
    const w = Math.max(...boxes.map((c) => c.x + c.width)) - l, h = Math.max(...boxes.map((c) => c.y + c.height)) - t;
    const zoom = Math.max(small ? plan.zoom * .85 : 0, Math.min(1.1, (room.width - (small ? 30 : 150)) / w, (room.height - 110) / h));
    return { zoom, x: area.width / 2 - (l + w / 2) * zoom, y: mid + 12 - (t + h / 2) * zoom };
  }
  const { scale, move, fly, zoomBy, follow: moves } = useCamera({ rf, space, map: plan, whole, closeTo, distant: 0, keepWhole: true, selected, navigation, readCamera });
  const size = Math.pow(1.09, Math.round(Math.log(scale) / Math.log(1.09)));

  // Which names fit at this scale. A lit path gets its names first.
  const before = useRef({});
  const shown = useMemo(() => {
    // On a small screen the topics come first.
    if (!map || (map.tight && !faded && size < whole().zoom * 1.6)) return null;
    const dots = [...star.values()].filter((n) => n.type === 'dot').map((n) => n.id), rank = (id) => (stateOf(by.get(id)) ? 6 : 0) + (worth[by.get(id).kind] ?? 0);
    const order = faded ? dots.filter((id) => lit.cards.has(id)).sort((a, b) => (b === lit.at) - (a === lit.at) || rank(b) - rank(a)) : dots.sort((a, b) => rank(b) - rank(a));
    // The name of a lit article may cover pale dots.
    const r = Math.max(D * size, Math.min(13, 92 * size)) / 2, solid = [...star.values()].filter((n) => !faded || n.type !== 'dot' || lit.cards.has(n.id)).map((n) => {
      const c = map.spots.get(n.id), x = c.x * size, y = c.y * size;
      if (n.type === 'dot') return { l: x - r, r: x + r, t: y - r, b: y + r };
      const g = map.grown(n), k = Math.min(1 / g, size / map.zoom) * Math.max(1, Math.min(1.25, size * 1.25)), b = map.cells.get(n.id), w = b.width * map.zoom * k / 2, h = b.height * map.zoom * k / 2;
      return { l: x - w, r: x + w, t: y - h, b: y + h };
    });
    const key = faded ? lit : null, old = before.current;
    const found = starNames(map.spots, order, (id) => names.get(id), solid, size, size <= whole().zoom * 1.08 ? room.width * .49 : Infinity, old.map === map && old.key === key ? old.found : undefined, lit?.at);
    before.current = { map, key, found };
    return found;
  }, [map, size, names, faded ? lit : null]);
  useLayoutEffect(() => light.set({ chosen: selected, ...lit, hint, names: shown }), [light, lit, hint, selected, shown]);

  // Too small to read, the name of a topic gives way to a ring.
  const rings = !!map && type.topic[0] * size / map.zoom < (phone ? 8.5 : 7.5);

  const tab = star.has(cursor) ? cursor : at ?? here ?? tree.root;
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
  function keyDown(e) {
    const id = e.target.closest('.react-flow__node')?.dataset.id;
    if (e.key === 'Escape') {
      // One step back: from an article to its topic, and so on to the full map.
      setFilter(null);
      if (!id) return rest();
      const back = isDot(id) ? headOf(id) : star.get(id).parent;
      if (!back || back === tree.root) full(); else if (isDot(id)) rest(); else visit(back);
      return step(back ?? id);
    }
    if (!id) return;
    if (e.key.startsWith('Arrow')) {
      e.preventDefault();
      const next = storyStep(id, e.key, plan.cells);
      if (next) step(next);
    } else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); press(e, { id }); }
  }

  const rest = () => { clearTimeout(later.current); setAt(null); point(null); aim(null); hold(null); };
  function full() { rest(); setHere(null); move(whole(), false); }
  function visit(id) { rest(); hold(id); setHere(id); quiet.current = performance.now() + 700; fly(id, 450); }
  function press(event, { id }) {
    setCursor(id);
    if (id === tree.root) { if (!here) jump(id); return full(); }
    if (isDot(id)) {
      if (scale < .4 && (phone || event.nativeEvent?.pointerType === 'touch')) { rest(); setHere(headOf(id)); return fly(id, 450); }
      clearTimeout(later.current); point(null); setAt(id); setHere(headOf(id));
      return jump(id);
    }
    const doc = star.get(id).doc;
    // The first press on a topic brings it closer, and the next one opens its page.
    if (here === id && doc) return jump(doc);
    if (doc) choose(doc);
    visit(id);
  }
  const trail = [];
  for (let id = here; id && id !== tree.root && star.has(id); id = star.get(id).parent) trail.unshift(id);
  const nameFor = (id) => { const n = star.get(id); return n.doc ? nameOf(by.get(n.doc)) : label(states, n.group); };
  // Links between topics show as a few strong lines.
  const bridges = links && rays === 'topics' && !lit ? mainBridges(story.wires.bridges) : [];
  const tip = pointed && isDot(pointed) && (!phone || hovers?.matches);
  return (
    <div className="canvasWrap storyWrap starWrap" style={{ '--mapScale': size }} data-light={faded ? 'path' : undefined} data-highlight={!!highlight || undefined} data-stage={size < .42 ? 'far' : 'near'} data-rings={rings || undefined}>
      <Filters docs={by} blocks={story.blocks} room={area.width} filter={filter} pick={(next) => { rest(); setLinks(false); unlight?.(); setFilter(next); }}
        bridges={story.wires.across.length ? links : null} toggle={() => { rest(); setFilter(null); setLinks(!links); }} />
      <div className="diagram" ref={host}
        onFocus={(e) => { if (e.target.matches('.react-flow__node:focus-visible')) point(e.target.dataset.id); }}
        onBlur={() => point(null)}>
        <Light.Provider value={light}>
          {map && <ReactFlow nodes={reachable} edges={none} nodeTypes={nodeTypes}
            minZoom={whole().zoom * .7} maxZoom={2} onInit={connect} defaultViewport={whole()} {...moves}
            nodesDraggable={false} nodesConnectable={false} edgesFocusable={false} nodesFocusable={false} elementsSelectable={false} ariaLabelConfig={guide}
            zoomOnScroll zoomOnDoubleClick={false} zoomOnPinch panOnDrag preventScrolling selectionKeyCode={null} deleteKeyCode={null} panActivationKeyCode={null}
            onNodeClick={press} onPaneClick={() => { rest(); setFilter(null); }}
            onNodeMouseMove={(e, { id }) => {
              if (performance.now() < quiet.current || (!e.movementX && !e.movementY)) return;
              if (isDot(id)) hover(id, null); else hover(null, id === tree.root ? null : id);
            }}
            onPaneMouseMove={() => hover(null, null)}
            onNodeMouseLeave={() => hover(null, null)}
            onKeyDown={keyDown} aria-label="Star map">
            <Dots />
            <ViewportPortal><svg className="starLines" width="1" height="1" aria-hidden="true">{ties}{limbs}</svg></ViewportPortal>
            {map && bridges.length > 0 && <Bridges map={map} list={bridges.filter(([a, b]) => map.cells.has(a) && map.cells.has(b))} />}
            {tip && <Tip doc={by.get(pointed)} topic={nameFor(headOf(pointed))} cell={plan.spots.get(pointed)} />}
          </ReactFlow>}
        </Light.Provider>
        {(stateful || trail.length > 0) && <nav className="storyTrail storyFloat" aria-label="Place on the map">
          {stateful && !trail.length && ['topics', 'states'].map((key) => <button key={key} type="button" aria-pressed={rays === key}
            onClick={() => { rest(); setHere(null); setRays(key); }}>{key === 'topics' ? 'By topic' : 'By state'}</button>)}
          {trail.length > 0 && <><button type="button" onClick={full}>Full map</button>
            {trail.map((id, i) => <React.Fragment key={id}><ChevronRight aria-hidden="true" />
              <button type="button" onClick={() => visit(id)}>{i === trail.length - 1 ? <b>{nameFor(id)}</b> : nameFor(id)}</button></React.Fragment>)}
            {star.get(here)?.doc && <><hr /><button type="button" onClick={() => jump(star.get(here).doc)}>About this topic</button></>}</>}
        </nav>}
      </div>
      <MapControls zoomBy={zoomBy} full={full} />
    </div>
  );
}
