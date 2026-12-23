import React, { useContext, useState } from 'react';
import { Icon } from './document-icon.jsx';
import { materialUrl } from '../core/materials.mjs';

const Context = React.createContext({ state: {}, update: () => {} });

// The two article surfaces swap on resize. Keep the selection in their common owner.
export function useSourceState(node) {
  const [saved, save] = useState({});
  const key = node.revision || node.id;
  const state = saved.key === key ? saved : { key };
  return { state, update: delta => save({ ...state, ...delta }) };
}

export function SourceContext({ value, children }) {
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

function selected(mark, state) {
  return state.choice === undefined ? mark.position === 0 && !!mark.item?.match : state.choice === mark.position;
}

export function CitationMark({ mark }) {
  const {state, update} = useContext(Context);
  const expanded = selected(mark, state);
  const { item, number, position, label } = mark;
  const match = item?.match;
  const name = match ? match.file + ', revision ' + match.commit.slice(0, 8) : item?.title || label;
  return <button className={item ? 'sourceMark' : 'sourceMissing'} data-cite={position}
    type="button" aria-expanded={expanded}
    aria-label={item ? 'Source ' + number + ', ' + name : 'Source needed for ' + label}
    onClick={() => update({choice: expanded ? -1 : position})}>{item ? number : 'Source needed'}</button>;
}

function Reference({ item }) {
  const [copy, setCopy] = useState('');
  async function copyReference() {
    try {
      await navigator.clipboard.writeText(item.resource);
      setCopy('Copied');
    } catch {
      setCopy('Select and copy the reference below.');
    }
  }
  const href = materialUrl(item.match?.href ?? item.resource);
  return <>
    <div className="sourceActions">
      {href && <a href={href} target="_blank" rel="noopener noreferrer nofollow" referrerPolicy="no-referrer">
        {item.match ? 'Open on GitHub' : 'Open ' + new URL(href).host} <Icon name="external"/>
      </a>}
      <button type="button" onClick={copyReference}>
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor"
          strokeWidth="1.6"><rect x="7" y="7" width="10" height="11" rx="2"/>
          <path d="M4.5 13H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v.5"/></svg>
        <span aria-live="polite">{copy === 'Copied' ? copy : 'Copy reference'}</span>
      </button>
    </div>
    {copy && copy !== 'Copied' && <div role="status" className="sourceFallback">
      {copy}<code>{item.resource}</code>
    </div>}
  </>;
}

function SourceNote({ item, number, close }) {
  const m = item.match;
  return <section className="sourceNote" aria-label={number ? 'Source ' + number : 'Article source'}>
    <div className="sourceTop">
      <span className="sourceFile">{m?.file || item.title || 'Source'}
        {m?.lines && <span> · {m.lines.includes('-') ? 'Lines' : 'Line'} {m.lines}</span>}
      </span>
      {close && <button aria-label="Close source" type="button" onClick={close}><Icon name="close"/></button>}
    </div>
    {m ? <div className="sourceRevision">
      <span className="sourceCommit" title={m.commit}>{m.commit.slice(0, 8)}</span>
      <span className="sourceState" title="File contents matched this commit when the map was built">
        <svg aria-hidden="true" width="13" height="13" viewBox="0 0 16 16" fill="none"
          stroke="currentColor" strokeWidth="1.7"><path d="M2 8l4 4 8-8"/></svg>Matched to Git
      </span>
    </div> : <div className="sourceFallback">
      {/^swh:/i.test(item.resource) && <span>Not checked against local Git</span>}
      <code>{item.resource}</code>
    </div>}
    {m?.excerpt !== undefined && <div className="sourceSample">
      <span aria-hidden="true">{m.lines.split('-')[0]}</span>
      {m.excerpt ? <code>{m.excerpt}</code> : <em>Blank line</em>}
    </div>}
    <Reference item={item}/>
  </section>;
}

export function SourceBlock({ marks, children }) {
  const {state, update} = useContext(Context);
  const current = marks.find(m => selected(m, state));
  function close(event) {
    event.currentTarget.closest('.sourceBlock')?.querySelector('[data-cite="' + current.position + '"]')
      ?.focus({preventScroll: true});
    update({choice: -1});
  }
  return <div className="sourceBlock" onKeyDown={event => {
    if (event.key === 'Escape' && current) { event.preventDefault(); close(event); }
  }}>
    {children}
    {current && (current.item
      ? <SourceNote key={current.position} item={current.item} number={current.number} close={close}/>
      : <div className="sourceGap" role="note">No source entry matches [^{current.label}].</div>)}
  </div>;
}

export function SourceGap({ gap }) {
  const {state, update} = useContext(Context);
  const open = state.open || [];
  const expanded = open.includes(gap.id);
  return <details className="sourceGap" open={expanded} onToggle={event => {
    if (event.currentTarget.open !== expanded)
      update({open: expanded ? open.filter(id => id !== gap.id) : [...open, gap.id]});
  }}>
    <summary><span>{gap.question}</span><b>Source needed<Icon name="right"/></b></summary>
    <div>{gap.reason}</div>
  </details>;
}

export function OtherSources({ items }) {
  return <details className="otherSources">
    <summary>Article sources ({items.length})</summary>
    {items.map((item, i) => <SourceNote key={i} item={item}/>)}
  </details>;
}
