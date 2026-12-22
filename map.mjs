import { documentStory } from './adapters/document-view.mjs';
import { render, saveHtml } from './cli/html.mjs';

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

try {
  const [action, project, arg, ...extra] = process.argv.slice(2);
  if (!project || extra.length || !(action === 'check' && (arg === undefined || arg === '--json') ||
      action === 'render' && arg && !arg.startsWith('--')))
    throw Error('Usage: node map.mjs check <project> [--json] | node map.mjs render <project> <file.html>');
  const model = documentStory(project);
  if (action === 'check') check(model.frames[0], arg === '--json');
  else {
    const bytes = saveHtml(arg, render(model));
    console.log(arg, '· 1 snapshot ·', bytes, 'bytes');
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
