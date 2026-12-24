import React, { createContext, useContext, useMemo, useState, useSyncExternalStore } from 'react';
import { ArrowDown, ArrowRight, Layers } from 'lucide-react';

// Keep the choice above keyed snapshots, scoped to this reader instance.
const Direction = createContext(null);

// A tall window has room for more ranks from top to bottom, a wide one from
// left to right. Without a media query keep the layout of the BB tab.
const portrait = globalThis.matchMedia?.('(orientation: portrait)');
function follow(notify) {
  portrait?.addEventListener?.('change', notify);
  return () => portrait?.removeEventListener?.('change', notify);
}

// Follow the window until the reader picks a direction by hand.
export function DirectionProvider({ children }) {
  const tall = useSyncExternalStore(follow, () => portrait?.matches ?? true);
  const [chosen, choose] = useState(null);
  const state = useMemo(() => [chosen ?? tall, choose], [chosen, tall]);
  return <Direction.Provider value={state}>{children}</Direction.Provider>;
}

export const useVertical = () => useContext(Direction)[0];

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
