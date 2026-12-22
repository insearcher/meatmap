import React, { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { Icon } from './document-icon.jsx';
import { watchSheetDrag } from './sheet-gesture.js';

const phone = globalThis.matchMedia?.('(max-width: 759px), (pointer: coarse) and (max-height: 540px)');
function subscribe(notify) {
  phone?.addEventListener?.('change', notify);
  return () => phone?.removeEventListener?.('change', notify);
}
export function usePhone() {
  return useSyncExternalStore(subscribe, () => !!phone?.matches);
}

const english = {
  read: 'Read', back: 'Back to map', expand: 'Expand article', close: 'Close article', contents: 'Contents',
};

// Keep the sheet outside the scroll container. Reading, opening a menu or
// dismissing the article must not resize or remount the underlying graph.
export function ArticleSheet({ mode, change, root, main, title, contents, panel, labels = english, children }) {
  const sheet = useRef(null);
  const action = useRef(null);
  const expanded = mode === 'full';
  const hidden = mode === 'closed';
  const close = () => change('closed');
  const toggle = () => change(expanded ? 'closed' : 'full');
  useLayoutEffect(() => {
    const map = root.current;
    map.inert = expanded;
    sheet.current.inert = hidden;
    main.current.inert = !expanded;
    // A card can reopen the same DOM node without going through search.
    if (!expanded) {
      main.current.querySelector('[data-match]')?.removeAttribute('data-match');
      main.current.scrollTop = 0;
    }
    if (!hidden) {
      action.current.focus({ preventScroll: true });
    }
    return () => { map.inert = false; };
  }, [mode, root, main]);
  useEffect(() => {
    if (hidden || panel) return;
    const stop = watchSheetDrag(sheet.current, main.current, expanded, change);
    const escape = event => {
      if (event.key === 'Escape' && !event.defaultPrevented) change('closed');
    };
    window.addEventListener('keydown', escape);
    return () => {
      stop();
      window.removeEventListener('keydown', escape);
    };
  }, [hidden, expanded, panel, main, change]);
  return (
    <section className="articleSheet" ref={sheet} data-sheet={mode} aria-label={title}>
      <div className="sheetBar" lang={labels.lang}>
        <button className="sheetAction" ref={action} type="button" aria-expanded={expanded} onClick={toggle}>
          <Icon name={expanded ? 'back' : 'right'} />
          {expanded ? labels.back : labels.read}
        </button>
        <button type="button" className="sheetGrip" aria-label={expanded ? labels.back : labels.expand}
          tabIndex={-1} onClick={toggle} />
        {expanded && contents && (
          <button type="button" aria-label={labels.contents} onClick={contents}><Icon name="list" /></button>
        )}
        <button type="button" aria-label={labels.close} onClick={close}><Icon name="close" /></button>
      </div>
      {children}
      {mode === 'peek' && (
        <button type="button" className="sheetExpand" tabIndex={-1}
          lang={labels.lang} aria-label={labels.expand} onClick={toggle} />
      )}
    </section>
  );
}
