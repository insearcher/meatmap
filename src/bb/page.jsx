import React, { useState } from 'react';
import { WorkMap } from './viewer.jsx';
import { Reader } from './reader.jsx';
import { BBDocuments } from './documents.jsx';
import { DirectionProvider } from '../direction.jsx';
import { flowsRight, wholeProject } from '../../integrations/bb/skills/meatmap/scripts/core/flow.mjs';
function Library({ stories }) {
  const [picked, pick] = useState(0);
  return (
    <>
      <nav className="storyLibrary" aria-label="Map stories">
        {stories.map((s, i) => (
          <button key={i} data-story={i} aria-pressed={i === picked} onClick={() => pick(i)}>
            {s.tab}
          </button>
        ))}
      </nav>
      <Reader story={stories[picked]} MapView={WorkMap} key={picked} />
    </>
  );
}
export function Page({ model, searchIds, sized }) {
  const opening = model.frames?.[model.start] ?? model.frames?.at(-1) ?? model;
  const views = opening.views ?? [{ ns: opening.nodes ?? [] }];
  return <DirectionProvider views={views} sized={sized}><MapReader model={model} searchIds={searchIds} /></DirectionProvider>;
}
function MapReader({ model, searchIds }) {
  const legacy = React.useMemo(
    () => (model.version === 1 && !flowsRight(model) ? wholeProject(model) : model),
    [model],
  );
  if ([3, 4].includes(model.version) && model.format === 'documents')
    return <BBDocuments model={model} searchIds={searchIds} />;
  if (model.version === 2 && model.stories) return <Library stories={model.stories} />;
  if (model.version === 2) return <Reader story={model} MapView={WorkMap} />;
  return <WorkMap data={legacy} />;
}
