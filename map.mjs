import { documentStory } from './adapters/document-view.mjs';
import { projectFiles } from './adapters/project-files.mjs';
import { parseProject, pin, resolve } from './core/documents.mjs';
import { render, saveHtml } from './cli/html.mjs';
import { matchCitations } from './cli/citations.mjs';

function check(frame, json) {
  const nodes = frame.nodes.map(({ id, title, kind, by, state, freshness, revision }) => ({
    id, title, role: kind, by, state, freshness, revision,
  }));
  const queue = nodes.filter(n => n.freshness !== 'current');
  const pending = queue.length > 0;
  if (json) {
    const data = { id: frame.key, title: frame.title, nodes, queue, pending };
    console.log(JSON.stringify(data, null, 2));
  } else {
    console.log('Documents ·', nodes.length, 'Links ·', frame.graph.length, 'Needs review ·', queue.length);
    for (const row of queue) console.log(row.id, '·', row.freshness, '·', row.title);
  }
  process.exitCode = pending ? 2 : 0;
}

function readEdition(action, folder, argument) {
  const project = parseProject(projectFiles(folder));
  if (action === 'pin') {
    const doc = project.by.get(argument);
    if (!doc || project.status.get(doc.id) !== 'current')
      throw Error('Unknown document or unresolved input');
    console.log(JSON.stringify(pin(doc)));
    return;
  }
  const { doc, current } = resolve(project, argument);
  if (!current) console.error('Historical edition. Read the current document before acting.');
  else if (project.status.get(doc.id) !== 'current') console.error('This document needs review.');
  process.stdout.write(doc.md);
}

try {
  const [action, project, arg, ...extra] = process.argv.slice(2);
  const valid = action === 'check'
    ? arg === undefined || arg === '--json'
    : ['render', 'pin', 'lookup'].includes(action) && arg && !arg.startsWith('--');
  const withPolicy = action === 'render' && extra.length === 2 && extra[0] === '--citation-policy';
  if (!project || (extra.length && !withPolicy) || !valid)
    throw Error('Usage: node map.mjs check <project> [--json] | render <project> <file.html> [--citation-policy FILE] | pin <project> <id> | lookup <project> <project-id>/<id>@<revision>');
  if (action === 'pin' || action === 'lookup') readEdition(action, project, arg);
  else {
    const model = documentStory(project);
    if (action === 'check') check(model.frames[0], arg === '--json');
    else {
      if (withPolicy) matchCitations(model.frames[0].nodes, extra[1]);
      const bytes = saveHtml(arg, render(model));
      console.log(arg, '· 1 snapshot ·', bytes, 'bytes');
    }
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
