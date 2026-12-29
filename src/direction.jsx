import React, { createContext, useContext, useMemo, useState, useSyncExternalStore } from 'react';
import { ArrowDown, ArrowRight, Layers } from 'lucide-react';
import { opensDown } from './orientation.js';

// Keep the choice above keyed snapshots, scoped to this reader instance.
const Direction = createContext(null);

const portrait = globalThis.matchMedia?.('(orientation: portrait)');
function follow(notify) {
  portrait?.addEventListener?.('change', notify);
  return () => portrait?.removeEventListener?.('change', notify);
}

// Follow the window until the reader picks a direction by hand. A frame that
// takes its height from the map has no shape of its own.
export function DirectionProvider({ children, views, sized = true }) {
  const tall = useSyncExternalStore(follow, () => portrait?.matches);
  const [chosen, choose] = useState(null);
  // A live update can add cards. Keep the map from turning while it is open.
  const [opening] = useState(views);
  const vertical = chosen ?? (!sized || opensDown(tall, opening));
  // A map with topics has three drawings. The prototype opens as a star.
  const [drawing, setDrawing] = useState('star');
  const state = useMemo(() => [vertical, choose, drawing, setDrawing], [vertical, drawing]);
  return <Direction.Provider value={state}>{children}</Direction.Provider>;
}

export const useVertical = () => useContext(Direction)[0];
export const useDrawing = () => useContext(Direction).slice(2);

export function SemanticZoomSwitch({ active, toggle, className }) {
  return (
    <button
      type="button"
      className={className}
      data-tool="semantic-zoom"
      aria-label="Semantic zoom"
      aria-pressed={active}
      onClick={toggle}
    >
      <Layers size={15} aria-hidden="true" />
      <span>Semantic zoom</span>
      <small>{active ? 'On' : 'Off'}</small>
    </button>
  );
}

export function DirectionSwitch({ className, labels }) {
  const [vertical, setVertical] = useContext(Direction);
  return (
    <div className="mapDirection" role="group" aria-label={labels?.direction ?? 'Graph direction'}>
      {[
        [false, labels?.right ?? 'Left to right', ArrowRight],
        [true, labels?.down ?? 'Top to bottom', ArrowDown],
      ].map(([down, label, Icon]) => (
        <button
          key={label}
          type="button"
          className={className}
          title={label}
          aria-label={label}
          aria-pressed={vertical === down}
          onClick={() => setVertical(down)}
        >
          <Icon size={16} aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}
