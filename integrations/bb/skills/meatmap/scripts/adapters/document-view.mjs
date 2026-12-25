import { documentFrame } from '../shared/adapters/document-view.mjs';
import { projectSeries } from './project-files.mjs';
import { gitCoverage } from './git-coverage.mjs';

export function documentStory(dir, flags = {}) {
  if (flags['--topics'] || flags['--audit'])
    throw Error('document projects use Markdown views and document links instead of --topics or --audit');
  const frames = projectSeries(dir, Number(flags['--history']) || 0).map(({ model, sha }) => documentFrame(model, {
    title: flags['--title'], sha, label: sha ? 'First available snapshot' : 'Working version',
  }));
  // Describe document changes without reading commit subjects or authors.
  for (let i = 1; i < frames.length; i++) {
    const previous = new Map(frames[i - 1].nodes.map((d) => [d.id, d.revision]));
    const changes = [];
    for (const n of frames[i].nodes) {
      if (previous.get(n.id) !== n.revision)
        changes.push((previous.has(n.id) ? 'Updated · ' : 'Added · ') + n.short);
      previous.delete(n.id);
    }
    for (const id of previous.keys()) changes.push('Removed · ' + id);
    const title = changes.length
      ? changes[0] + (changes.length > 1 ? ' and ' + (changes.length - 1) : '')
      : 'No document changes';
    frames[i].label = (frames[i].sha ? '' : 'Working version · ') + title;
  }
  const current = frames.at(-1);
  if (flags['--git']) current.git = gitCoverage(flags['--git'], current.nodes);
  return { version: 3, format: 'documents', start: frames.length - 1, frames };
}
