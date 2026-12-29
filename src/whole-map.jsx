import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon } from './document-icon.jsx';

// What the drawings of a whole base share: the room for the map, its camera
// and the zoom buttons.
export const controls = 42;
export const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

let ink;
// Card titles use a semibold face. Estimate the width where there is no canvas.
export function widthOf(word, font, weight = 600) {
  ink ??= document.createElement('canvas').getContext?.('2d') || false;
  if (!ink) return word.length * .6;
  ink.font = weight + ' 100px ' + font;
  return ink.measureText(word).width / 100;
}

// The first drawing can come before the font. Fit the names again once it is here.
export function useFont(host, docs) {
  const [drawn, setDrawn] = useState(false);
  useEffect(() => {
    let live = true;
    const text = [...new Set(docs.map((d) => d.short || d.title).join(''))].join('');
    document.fonts?.load('600 16px ' + (getComputedStyle(host.current).fontFamily || 'sans-serif'), text)
      .then(() => { if (live) setDrawn(true); }, () => {});
    return () => { live = false; };
  }, [docs]);
  return drawn;
}

// The free part of the window. The window shapes the map only while all of it
// is in sight. An article that opens beside a card must not move the cards
// around it.
export function useRoom(phone, sheet) {
  const host = useRef(null);
  const [measured, measure] = useState(null);
  const area = measured ?? { width: 700, height: 500 };
  const top = phone ? controls : 0, bottom = phone ? (sheet === 'peek' ? area.height * .45 : 0) : controls;
  const room = { width: area.width, height: Math.max(80, area.height - top - bottom) };
  const [frame, setFrame] = useState(null);
  useLayoutEffect(() => {
    const read = () => measure({ width: host.current.clientWidth || 700, height: host.current.clientHeight || 500 });
    const watch = new ResizeObserver(read);
    watch.observe(host.current);
    read();
    return () => watch.disconnect();
  }, []);
  function settle() {
    if (frame?.width !== room.width || frame.height !== room.height) setFrame(room);
  }
  return { host, measured, area, top, bottom, room, frame: frame ?? room, settle };
}

// `whole` and `closeTo` give the camera for the full map and for one card.
// Below the `distant` scale a card is too small to read. With `keepWhole` a map
// that was in sight as a whole stays so when an article opens beside it.
export function useCamera({ rf, space, map, whole, closeTo, distant, keepWhole = false, selected, navigation, readCamera }) {
  const { area, top, bottom, room, settle } = space;
  const [zoomed, setScale] = useState(null);
  const moved = useRef(false);
  const flight = useRef(null);
  function move(camera, manual = true, duration = reducedMotion() ? 0 : 280) {
    moved.current = manual;
    flight.current = null;
    if (!manual) settle();
    rf?.setViewport(camera, { duration });
    setScale(camera.zoom);
  }
  // An article can open beside the map during a flight. The flight then ends at
  // the same card in the smaller window.
  function fly(id, duration = 280) {
    if (reducedMotion()) duration = 0;
    move(closeTo(id), true, duration);
    flight.current = { id, until: performance.now() + duration + 300 };
  }
  // Move only when the card is out of sight or too small to read.
  function show(id) {
    const v = rf?.getViewport(), c = map.cells.get(id);
    if (!v || !c) return;
    const x = v.x + c.x * v.zoom, y = v.y + c.y * v.zoom;
    if (v.zoom >= distant && x >= 0 && y >= top && x + c.width * v.zoom <= area.width && y + c.height * v.zoom <= top + room.height) return;
    fly(id);
  }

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
    last.current = { map, ...area, whole: whole() };
    if (!old || !moved.current) return move(whole(), false, 0);
    if (keepWhole && ['x', 'y'].every((k) => Math.abs(rf.getViewport()[k] - old.whole[k]) < 3) && Math.abs(rf.getViewport().zoom / old.whole.zoom - 1) < .01) return move(whole(), false, 0);
    const going = flight.current;
    if (going && performance.now() < going.until) return fly(going.id);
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
    if (action === 'fit') return key ? fly(key) : move(whole(), false);
    if (id) show(id);
  }, [rf, navigation]);

  function zoomBy(factor) {
    const v = rf?.getViewport();
    if (!v) return;
    const zoom = Math.min(2, Math.max(Math.min(.02, whole().zoom * .7), v.zoom * factor)), x = area.width / 2, y = top + room.height / 2;
    move({ zoom, x: x - (x - v.x) * zoom / v.zoom, y: y - (y - v.y) * zoom / v.zoom }, true, reducedMotion() ? 0 : 110);
  }
  const follow = {
    onMoveStart: (event) => { if (event) { moved.current = true; flight.current = null; } },
    onMove: (_, v) => setScale(v.zoom),
  };
  return { scale: zoomed ?? whole().zoom, move, fly, zoomBy, follow };
}

export function MapControls({ zoomBy, full }) {
  return (
    <div className="zoomTools" aria-label="Map controls">
      <button className="tool" aria-label="Zoom out" title="Zoom out" onClick={() => zoomBy(1 / 1.4)}><Icon name="minus" /></button>
      <button className="tool" aria-label="Full map" title="Full map" onClick={full}><Icon name="fit" /></button>
      <button className="tool" aria-label="Zoom in" title="Zoom in" onClick={() => zoomBy(1.4)}><Icon name="plus" /></button>
    </div>
  );
}
