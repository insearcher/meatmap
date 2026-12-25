import React, { useState } from 'react';

// Only the explicitly bound, single-frame OKF reader mounts this component.
// Historical articles belong to the same snapshot. They are never Git frames.
export function OkfLinks({ model, n, direction, jump, useArticle }) {
  const [picked, pick] = useState(null);
  const { content } = useArticle(model, 0, picked || n, !!picked);
  const nodes = model.frames[0].nodes;
  const current = new Map(nodes.map(d => [d.okf.id, d]));
  const key = (id, h) => JSON.stringify([id, h]);
  const history = new Map(model.okf.history.map(d => [key(d.okf.id, d.revision), d]));
  const links = n.okf.links;
  const listed = new Set(links.map(l => l.id));
  const refs = [...new Set(n.okf.refs)].filter(id => !listed.has(id));
  // The graph counter includes references in a paired snapshot. Keep each
  // relation clickable even when several of them point to the same article.
  const outgoing = [];
  if (direction !== 'incoming') for (const article of nodes) {
    let used = false;
    for (const link of article.okf.links) {
      if (link.id !== n.okf.id) continue;
      if (link.type === 'refs') outgoing.push({ article, reference: link });
      else if (link.role === 'input' && link.h) used = true;
    }
    if (used) outgoing.push({ article });
  }
  const incoming = direction === 'outgoing' ? [] :
    [...links, ...refs.map(id => ({ id, role: 'Reference', h: '', reason: '' }))];
  if (picked) return <>
    <button className="line" onClick={() => pick(null)}>Back to connections</button>
    <p>Earlier edition · {picked.revision.slice(0, 12)}</p>
    <article className="text" data-edition={picked.revision}>{content}</article>
  </>;
  return <>
    {incoming.map(({ id, h, role, reason }, i) => {
      const now = current.get(id);
      const old = h && h !== now?.revision && history.get(key(id, h));
      const unavailable = h && h !== now?.revision && !old;
      return <div key={i}>
        <p>{role} · {id}{reason && ' · ' + reason}</p>
        {unavailable && <strong>Cited edition unavailable in this snapshot</strong>}
        {old && <button className="line" data-edition={h} onClick={() => pick(old)}>
          Cited edition · {old.title} · {h.slice(0, 12)}
        </button>}
        {now && <button className="line" data-current={now.id} onClick={() => jump(now.id)}>
          {h === now.revision ? 'Cited and current' : 'Current'} · {now.title}
        </button>}
        {!now && <p>Current article unavailable</p>}
      </div>;
    })}
    {outgoing.map(({ article, reference }, i) => <div key={i}>
      {reference && <p>{reference.role}{reference.reason && ' · ' + reference.reason}</p>}
      <button className="line" onClick={() => jump(article.id)}>
        {reference ? 'Referenced by' : 'Used by'} · {article.title}
      </button>
    </div>)}
    {!incoming.length && !outgoing.length && <p>No related articles in this snapshot.</p>}
  </>;
}
