import React, { useRef, useState } from 'react';
import { mapFragment, sectionLinks, shareAddress } from './map-link.js';

export function Share({ doc, tree, path, goal, outline, open }) {
  const own = tree.entries.get(doc.id);
  const parent = tree.entries.get('group:' + doc.id) || (own?.items ? own : tree.entries.get(own?.parents.at(-1)));
  const options = [['Article', doc.title, mapFragment('article', doc.id, path?.id)]];
  if (parent) options.push(['Topic', parent.title, mapFragment('topic', parent.id.replace(/^group:/, ''), path?.id)]);
  if (path) options.push([goal ? 'Goal' : 'Question', path.title, mapFragment('question', path.id)]);
  for (const { title, key } of sectionLinks(outline))
    options.push(['Section', title, mapFragment('article', doc.id, path?.id, key)]);

  const [picked, pick] = useState(null);
  const [status, say] = useState('');
  const input = useRef(null);
  const fragment = options.find(([, , ref]) => ref === picked)?.[2] ?? options[0][2];
  const address = shareAddress(window.location.href, fragment, window.top !== window);
  async function copy() {
    try {
      await navigator.clipboard.writeText(address);
      if (input.current?.value === address) say('Copied');
    } catch {
      if (input.current?.value !== address) return;
      input.current.focus();
      input.current.select();
      say('Copy the selected address.');
    }
  }
  return (
    <>
      <div className="docMenu">
        <input aria-label="Map link" ref={input} value={address} readOnly onFocus={e => e.target.select()} />
        <div className="shareButtons">
          <button type="button" onClick={copy}>Copy link</button>
          <button type="button" onClick={() => open(fragment)}>Open here</button>
        </div>
        <div role="status">{status || (fragment === address
          ? 'Append this fragment to the same map’s address.'
          : 'This link opens the version at this address.')}</div>
      </div>
      {options.map(([kind, title, ref]) => (
        <button key={ref} type="button" aria-pressed={ref === fragment}
          onClick={() => { pick(ref); say(''); }}>
          <small>{kind}</small><span>{title}</span>
        </button>
      ))}
    </>
  );
}
