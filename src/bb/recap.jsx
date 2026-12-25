import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { ArrowLeft, ChevronRight, FileText, X } from 'lucide-react';
import { recapRows } from './recap.js';
import { SourceContext, useSourceState } from '../source-notes.jsx';
import { norm } from '../../core/model.mjs';
import { findSection } from '../map-link.js';

export const recapTitle = 'Where we left off';
const copy = {
  back: 'Back', home: 'Summary', hide: 'Hide panel',
  trace: 'Explore on the map', pending: 'What’s open', clear: 'Clear highlight',
  current: 'Current', then: 'At the decision', inputs: 'Based on',
  cited: 'Cited edition', missing: 'Cited edition unavailable in this snapshot',
  original: 'Open file in BB', compare: 'Compare with current', check: 'Check source',
  roles: { goal:'Goal', decision:'Decision', synthesis:'Overview', report:'Report',
    question:'Question', task:'Task', idea:'Proposal', topic:'Topic' },
  states: { active:'In progress', me:'Needs you', them:'Awaiting reply', pause:'Paused', idea:'Idea' },
  review: 'An input changed. Compare the cited edition with the current one.',
  blocked: 'Related inputs are waiting for review.',
  unavailable: 'An earlier input is missing from this snapshot.',
  count: n => n ? 'Open items · ' + n : 'No open tasks or questions',
};
function Entry({ doc, note, onClick }) {
  return <button type="button" className="recapEntry" data-recap-id={doc.id} onClick={onClick}>
    {doc.no && <span className="recapNo">{String(doc.no).padStart(2, '0')}</span>}
    <span>{doc.title}{note && <small>{note}</small>}</span>
    <ChevronRight size={15} aria-hidden="true" />
  </button>;
}

function Summary({ slice, initial, select }) {
  const rows = useMemo(() => recapRows(slice, initial), [slice, initial]);
  const lead = rows.changed || rows.focus;
  const detail = ({ missing: copy.unavailable, blocked: copy.blocked, review: copy.review })[lead.freshness];
  function entry(doc) {
    const note = doc.freshness && doc.freshness !== 'current' ? copy.check : copy.states[doc.state] || copy.roles[doc.kind];
    return <Entry key={doc.id} doc={doc} note={note} onClick={() => select(doc.id)} />;
  }
  return <>
    <button className="recapFocus" type="button" onClick={() => select(lead.id)}>{lead.title}</button>
    <p className="recapCount">{detail || copy.count(rows.open)}</p>
    {!!rows.picks.length && <section><h3>{copy.trace}</h3>{rows.picks.map(entry)}</section>}
    {!!rows.rest.length && <section><h3>{copy.pending}</h3>{rows.rest.map(entry)}</section>}
  </>;
}

function RecapArticle({ row, model, index, follow, preview, review, useArticle, inspect, query, section }) {
  const { doc } = row;
  const { content, outline } = useArticle(model, row.frame, doc, true);
  const sources = useSourceState(doc);
  const article = useRef(null);
  useLayoutEffect(() => {
    const term = query && norm(query);
    if (!term) return;
    const hit = [...article.current.querySelectorAll('p,li,td,th,h2,h3,h4,h5,h6,pre')]
      .find(el => norm(el.textContent).includes(term));
    if (hit) {
      hit.setAttribute('data-match', '');
      hit.scrollIntoView?.({ block: 'nearest' });
    }
  }, [content, query]);
  // A link to a heading waits for the text. An outdated anchor opens the top.
  useLayoutEffect(() => {
    const heading = section && findSection(outline, section);
    if (heading) article.current.querySelector('[data-section="' + heading.i + '"]')?.scrollIntoView?.({ block: 'start' });
  }, [content, section]);
  const now = index.current.get(doc.id);
  const inputs = index.inputs(row);
  const tag = [!row.active && copy.cited, copy.roles[doc.kind], doc.by].filter(Boolean).join(' · ');
  return <>
    <div className="recapMeta">
      <span>{tag}</span>
      {preview && <button type="button" title={copy.original} aria-label={copy.original}
        onClick={() => preview(doc.id, row.frame)}><FileText size={16} /></button>}
    </div>
    {!row.active && now && now.doc.revision !== doc.revision && <button type="button" className="recapCompare" data-recap-current=""
      onClick={() => follow(now)}>{copy.compare}<ChevronRight size={15} /></button>}
    {row.active && review(doc) && <button type="button" className="checkNote"
      data-freshness={doc.freshness} onClick={inspect}>{review(doc)}<ChevronRight size={15} /></button>}
    <article ref={article} className="text" data-selected={doc.id} data-edition={doc.revision}>
      <SourceContext value={sources}>{content}</SourceContext>
    </article>
    {!!inputs.length && <section>
      <h3>{doc.kind === 'decision' ? copy.then : copy.inputs}</h3>
      {inputs.map(({ key, cited, now, name }) => <React.Fragment key={key}>
        {cited
          ? <Entry doc={cited.doc} note={cited.active ? copy.roles[cited.doc.kind] : copy.cited} onClick={() => follow(cited)} />
          : <p className="recapGap">{copy.missing} · {now?.doc.title || name}</p>}
        {now && now.doc.revision !== cited?.doc.revision &&
          <Entry doc={now.doc} note={copy.current} onClick={() => follow(now)} />}
      </React.Fragment>)}
    </section>}
  </>;
}

export function Recap({ depth, row, close, back, clear, ...props }) {
  const title = useRef(null);
  useEffect(() => {
    title.current?.focus({ preventScroll: true });
  }, [row?.key]);
  return <aside className="recap" aria-label={recapTitle} id="recap">
    <header>
      {row ? <button type="button" ref={title} onClick={back} data-recap-back="">
        <ArrowLeft size={15} />{depth > 1 ? copy.back : copy.home}
      </button> : <strong>{recapTitle}</strong>}
      {row && <button type="button" className="recapClear" onClick={clear}>{copy.clear}</button>}
      <button type="button" onClick={close} title={copy.hide} aria-label={copy.hide}><X size={16}/></button>
    </header>
    <div className="recapBody" key={row?.key || 'summary'}>
      {row ? <RecapArticle {...props} row={row} /> : <Summary {...props} />}
    </div>
  </aside>;
}
