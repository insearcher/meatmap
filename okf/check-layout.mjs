// Test the exact emitted graph with the renderer's own layout and orientation functions.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const [, , cli, output] = process.argv;
const moduleAt = name => import(pathToFileURL(path.resolve(path.dirname(cli), name)).href);
const { layoutView } = await moduleAt('core/overview.mjs');
const { viewFlowsRight } = await moduleAt('core/direction.mjs');
const { cardSize } = await moduleAt('core/card-data.mjs');
const { screenAxes, topicCurve } = await moduleAt('src/orientation.js');
const html = fs.readFileSync(output, 'utf8');
const data = JSON.parse(html.split('<script type="application/json" id="graph-data">')[1].split('</script>')[0]);
assert.equal(data.frames.length, 1);
const [frame] = data.frames;
const graph = frame.graph;
const order = frame.nodes.map(n => n.id);
const ids = new Set(order);
assert.equal(ids.size, order.length);
assert.deepEqual(new Set(frame.views[0].ns.map(n => n.id)), ids);
for (const e of graph) assert(ids.has(e.a) && ids.has(e.b));

let layouts = 0, projections = 0;
const widths = [320, 360, 710, 1100, 1440];
function verify(v) {
  assert(viewFlowsRight(v, cardSize), 'a route goes backwards');
  layouts++;
  const owner = new Map(v.ns.map(n => [n.id, n.id]));
  for (const g of v.groups ?? []) for (const member of g.members) {
    assert(!owner.has(member) && ids.has(member) && owner.has(g.id));
    owner.set(member, g.id);
  }
  const expected = graph.flatMap((e, i) => owner.has(e.a) && owner.has(e.b) ? [i] : []);
  assert.deepEqual([...v.internal, ...v.es.flatMap(e => e.raw)].sort((a,b) => a-b), expected);
  for (const i of v.internal) assert.equal(owner.get(graph[i].a), owner.get(graph[i].b));
  for (const edge of v.es) for (const i of edge.raw) {
    const { a, b, rel } = graph[i];
    assert(!edge.undirected || rel !== 'section', 'a parent relationship lost direction');
    assert((owner.get(a) === edge.a && owner.get(b) === edge.b) ||
           (edge.undirected && owner.get(a) === edge.b && owner.get(b) === edge.a));
  }
  for (const vertical of [false, true]) {
    const axis = vertical ? 1 : 0;
    const { point } = screenAxes(vertical, cardSize.width, cardSize.height, cardSize.step, 168);
    const pos = new Map(v.ns.map(n => [n.id, point(n.x, n.y)]));
    for (const edge of v.es) {
      const start = [...pos.get(edge.a)], end = [...pos.get(edge.b)];
      const pad = (vertical ? cardSize.height : cardSize.width)/2;
      start[axis] += pad;
      end[axis] -= pad;
      const via = (edge.via ?? []).map(q => point(...q));
      const curve = topicCurve(...start, ...end, via, vertical);
      const nums = curve.split(' ').filter(x => x !== 'M' && x !== 'C').map(Number);
      for (const width of widths) for (let j = 2+axis; j < nums.length; j += 2)
        assert(nums[j]*width/1100 > nums[j-2]*width/1100, 'non-monotone curve');
    }
    projections += widths.length;
  }
}
for (const v of frame.views) verify(v);
const all = frame.views.flatMap(v => v.groups || []);
assert(all.length <= 10, 'too many groups for exhaustive checks (max 10)');
let groupings = 0;
for (let mask = 0; mask < 2 ** all.length; mask++) {
  const groups = all.filter((_, i) => mask & (1 << i));
  const members = groups.flatMap(g => [g.id,...g.members]);
  if (new Set(members).size !== members.length) continue;
  const view = layoutView({id:'fold', order, groups}, graph, cardSize);
  verify({...view, groups});
  groupings++;
}
const reopened = layoutView({id:'main', order, groups:[]}, graph, cardSize);
assert.deepEqual(reopened.ns.map(n => [n.id,n.x,n.y]), frame.views[0].ns.map(n => [n.id,n.x,n.y]));
console.log(JSON.stringify({nodes:order.length, edges:graph.length, views:frame.views.length,
                            groupings, layouts, projections, widths, reopened:true}));
