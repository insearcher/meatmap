import React, { useEffect, useMemo, useState } from 'react';
import { norm } from '../core/model.mjs';
import { queryLimit } from '../core/document-search.mjs';

export function DocumentSearch({ source, active, onPick, children }) {
  const labels = source.labels;
  const [query, setQuery] = useState('');
  const [reply, setReply] = useState(null);
  const text = query.trim();
  const request = useMemo(() => text && norm(text) ? { source, text } : null, [source, text]);
  const current = request && reply?.request === request ? reply : null;

  useEffect(() => {
    setReply(null);
    if (!request) return;
    const controller = new AbortController();
    const { signal } = controller;
    const timer = setTimeout(async () => {
      let end = performance.now() + 12;
      for (const _ of source.indexBodies()) {
        if (performance.now() < end) continue;
        await new Promise((resume) => setTimeout(resume, 0));
        if (signal.aborted) return;
        end = performance.now() + 12;
      }
      setReply({ request, hits: source.find(text) });
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [source, text, request]);

  function pick(id) {
    setQuery('');
    onPick(id, hits.find(hit => hit.doc.id === id)?.inText ? text : '');
  }
  const pending = request && !current;
  const hits = current?.hits || [];
  return (
    <>
      <div className="documentSearch">
        <input type="search" value={query} maxLength={queryLimit} aria-label={labels?.search ?? 'Search documents'}
          placeholder={labels?.search ?? 'Search documents'}
          onChange={(e) => setQuery(e.target.value.slice(0, queryLimit))}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === 'Enter' && !pending && hits.length === 1) pick(hits[0].doc.id);
            if (e.key === 'Escape' && query) {
              e.preventDefault();
              e.stopPropagation();
              setQuery('');
            }
          }} />
        <div role="status">
          {pending ? labels?.pending ?? 'Searching…' : text && (hits.length
            ? (labels?.matches ?? 'Matches: ') + hits.length : labels?.empty ?? 'No matches.')}
        </div>
      </div>
      {text && (
        <div className="documentResults" key={text}>
          {hits.map(({ doc, caption, inText }) => (
            <button type="button" className="documentHit" key={doc.id} data-open={doc.id}
              aria-current={active === doc.id ? 'location' : undefined} onClick={() => pick(doc.id)}>
              <span className="outlineNumber">{String(doc.no).padStart(2, '0')}</span>
              <span>
                {doc.title}
                <small>{source.role(doc)}{inText ? ' · ' + (labels?.text ?? 'In text') : caption ? ' · ' + caption : ''}</small>
              </span>
            </button>
          ))}
        </div>
      )}
      {children(!!text)}
    </>
  );
}
