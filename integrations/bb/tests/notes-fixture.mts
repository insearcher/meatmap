// Flat session notes in four snapshots, for the older reader and its validation.
import { inspect } from '../skills/meatmap/scripts/core/graph.mjs';
import { project } from '../skills/meatmap/scripts/cli/present.mjs';

const note = (id, kind, state, extra, title) =>
  [id + '.md', ['---', 'id: ' + id, 'kind: ' + kind, 'state: ' + state, 'by: Cafe', ...extra, '---', '# ' + title, '', 'A fictional note.'].join('\n')];
const goal = note('goal', 'goal', 'active', ['source: brief/1'], 'Shorten the lunch queue');
const menu = note('menu', 'result', 'done', ['source: brief/1', 'answer: menu/1'], 'A shorter menu saves two minutes');
const price = note('price', 'result', 'done', ['source: brief/2', 'answer: price/1'], 'Prices stay the same');
const choice = note('choice', 'decision', 'done', ['source: summary/1', 'answer: summary/2'], 'Try the short menu');
export const notes = project([[goal], [goal, menu], [goal, menu, price], [goal, menu, price, choice]].map((list) => {
  const files = new Map(list);
  return { files, inbox: [], graph: inspect(files, []) };
}), { title: 'Cafe' });
