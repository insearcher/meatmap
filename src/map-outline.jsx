import React, { useLayoutEffect, useRef, useState } from 'react';
import { ArrowDownToLine, ArrowUpToLine, ChevronRight, ChevronUp, LayoutGrid, PanelLeft, X } from 'lucide-react';
import { DocumentSearch } from './document-search.jsx';

const english = {
  title: 'Оглавление', all: 'Вся карта', close: 'Закрыть оглавление',
  expand: 'Expand', collapse: 'Collapse',
};

export function OutlineToggle({ open, onClick, labels = english }) {
  return (
    <button type="button" className="outlineToggle" aria-label={open ? labels.close : 'Открыть оглавление'}
      title={open ? labels.close : 'Открыть оглавление'} aria-controls="mm-left"
      aria-expanded={open} onClick={onClick}>
      <PanelLeft size={17} aria-hidden="true" />
    </button>
  );
}

// Show one path even when a branch has many levels. The last button folds
// the current group, while an ancestor goes directly to that level.
export function LevelTrail({ path, tree, back, move, vertical }) {
  const rail = useRef(null);
  useLayoutEffect(() => {
    rail.current.scrollLeft = rail.current.scrollWidth;
  }, [path]);
  return (
    <nav className="levelTrail" aria-label="Group path">
      <button type="button" onClick={() => back('')} aria-label="Return to overview">
        <LayoutGrid size={15} />
      </button>
      <div className="levelPath" ref={rail}>
        {path.map((key, index) => {
          const entry = tree.entries.get(key);
          const current = index === path.length - 1;
          return (
            <div key={key} className={'levelStep' + (current ? ' current' : '')}>
              <ChevronRight size={13} aria-hidden="true" />
              <button type="button" data-crumb={key}
                aria-label={(current ? 'Collapse ' : 'Return to ') + entry.title}
                aria-current={current ? 'location' : undefined}
                onClick={() => back(current ? path[index - 1] || '' : key)}>
                <span>{entry.title}</span>
                {current && <ChevronUp size={14} />}
              </button>
            </div>
          );
        })}
      </div>
      <button type="button" aria-label="Go to group entry" onClick={() => move(false)}>
        <ArrowUpToLine size={15} transform={vertical ? undefined : 'rotate(-90)'} />
      </button>
      <button type="button" aria-label="Go to group exit" onClick={() => move(true)}>
        <ArrowDownToLine size={15} transform={vertical ? undefined : 'rotate(-90)'} />
      </button>
    </nav>
  );
}

// Disclosure belongs to the list. Only a title press can move the canvas.
export function MapOutline({ tree, active, open, onSelect, onClose, search, onPick, labels = english }) {
  const [expanded, setExpanded] = useState(new Set());
  const list = useRef(null);
  const [visited, setVisited] = useState(open);
  useLayoutEffect(() => { if (open) setVisited(true); }, [open]);
  const mounted = open || visited;
  const selected = tree.entries.get(active);

  useLayoutEffect(() => {
    if (!open) return;
    if (selected) {
      setExpanded((old) => new Set([...old, ...selected.parents, selected.id]));
    }
    const tick = requestAnimationFrame(() => {
      const area = list.current;
      const row = area?.querySelector('[aria-current]');
      if (!row) return;
      const rect = row.getBoundingClientRect();
      const bounds = area.getBoundingClientRect();
      if (!selected) area.scrollTop = 0;
      else if (rect.y < bounds.y || rect.bottom > bounds.bottom ||
          (selected.items && rect.top > bounds.top + bounds.height / 2))
        area.scrollTop += rect.y - bounds.y - 36;
    });
    return () => cancelAnimationFrame(tick);
  }, [selected, open]);

  function toggle(id) {
    setExpanded((old) => {
      const next = new Set(old);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function rows(items) {
    return items.map(({ id, title, number, items: kids, count, members }) => {
      const shown = expanded.has(id);
      return (
        <li key={id}>
          <div className="outlineRow" data-current={active === id || undefined}>
            {kids && (
              <button type="button" className="outlineArrow" aria-expanded={shown}
                aria-label={(shown ? labels.collapse : labels.expand) + ' ' + title}
                onClick={() => toggle(id)}>
                <ChevronRight size={14} aria-hidden="true" />
              </button>
            )}
            <button type="button" className="outlineName" data-outline-id={id}
              aria-current={active === id ? 'location' : undefined}
              onClick={() => {
                if (kids && !shown) toggle(id);
                onSelect(id);
              }}>
              {!kids && <span className="outlineNumber">{number}</span>}
              <span>{title}</span>
              {kids && <span className="outlineCount">{members ?? count}</span>}
            </button>
          </div>
          {kids && shown && <ul>{rows(kids)}</ul>}
        </li>
      );
    });
  }

  function browse(hidden) {
    return (
      <div className="outlineList" ref={list} hidden={hidden}>
        <div className="outlineRow" data-current={!selected || undefined}>
          <button type="button" className="outlineName" data-outline-id=""
            aria-current={!selected ? 'location' : undefined} onClick={() => onSelect('')}>
            <LayoutGrid size={14} aria-hidden="true" />
            <span>{labels.all}</span><span className="outlineCount">{tree.count}</span>
          </button>
        </div>
        {mounted && <ul>{rows(tree.items)}</ul>}
      </div>
    );
  }

  return (
    <aside className="mapOutline" aria-label={labels.title}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onClose();
        }
      }}>
      <div className="outlineHead">
        <strong>{labels.title}</strong>
        <button type="button" aria-label={labels.close} onClick={onClose}><X size={15} aria-hidden="true" /></button>
      </div>
      {mounted && search
        ? <DocumentSearch source={search} active={active} onPick={onPick}>{browse}</DocumentSearch>
        : browse(false)}
    </aside>
  );
}
