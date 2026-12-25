import React, { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { PanelRight } from 'lucide-react';

const both = globalThis.matchMedia?.('(min-width: 1040px)');
function follow(notify) {
  both?.addEventListener?.('change', notify);
  return () => both?.removeEventListener?.('change', notify);
}

// Store the order in which the user opened the sidebars. On a smaller screen
// the most recently used pane wins. A dismissed panel stays closed.
export function useRails(startReading = false) {
  const roomy = useSyncExternalStore(follow, () => !!both?.matches);
  const [sides, setSides] = useState(startReading ? ['right'] : []);
  const visible = roomy ? sides : sides.slice(-1);
  useLayoutEffect(() => {
    if (!roomy && sides.length > 1) setSides(sides.slice(-1));
  }, [roomy, sides]);
  function setSide(side, on) {
    setSides(old => {
      const remaining = old.filter(x => x !== side);
      if (!on) return remaining;
      return roomy ? remaining.concat(side) : [side];
    });
  }
  return { left:visible.includes('left'), right:visible.includes('right'), last:visible.at(-1), setSide };
}

export function ArticleToggle({ open, onClick }) {
  const title = open ? 'Close article' : 'Open article';
  return (
    <button type="button" className="articleToggle" aria-label={title} title={title}
      aria-expanded={open} aria-controls="mm-right" onClick={onClick}>
      <PanelRight size={17} aria-hidden="true" />
    </button>
  );
}

export function Rail({ side, open, children }) {
  const box = useRef(null);
  useLayoutEffect(() => { box.current.inert = !open; }, [open]);
  return (
    <div ref={box} id={'mm-' + side} className={'slideRail rail-' + side}
      data-open={open || undefined} aria-hidden={!open}>
      <div className="railInner">{children}</div>
    </div>
  );
}
