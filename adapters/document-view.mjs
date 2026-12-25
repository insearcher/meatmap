import { cardSize } from '../core/card-data.mjs';
import { parseProject } from '../core/documents.mjs';
import { projectFiles } from './project-files.mjs';
import { layoutView } from '../core/overview.mjs';
import { documentData } from '../core/document-data.mjs';

export function documentFrame(model, { title, label = 'Current project', sha = null } = {}) {
  const { key, main } = model;
  const { nodes, graph, specs } = documentData(model);
  return {
    key,
    title: title || model.title,
    initial: main.initial || nodes[0].id,
    ...(main.paths && { paths: main.paths }),
    ...(main.goals && { goals: main.goals }),
    ...(main.startFolded && { startFolded: true }),
    label,
    sha,
    steps: model.steps.map(({ longTitle, label, focus, src }) => ({
      label: (longTitle || label).replace(/^\d{2}:\d{2} · /, ''),
      focus,
      src,
    })),
    nodes,
    graph,
    views: specs.map((spec) => layoutView(spec, graph, cardSize)),
  };
}

export function documentStory(dir) {
  const frame = documentFrame(parseProject(projectFiles(dir)));
  return { version: 3, format: 'documents', start: 0, frames: [frame] };
}
