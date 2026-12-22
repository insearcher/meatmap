import assert from 'node:assert/strict';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const core = name => import(pathToFileURL(path.resolve(path.dirname(process.argv[2]),'core',name+'.mjs')));
const {layoutView} = await core('overview');
const {viewFlowsRight} = await core('direction');
const dep = (a,b) => ({a,b,type:'uses'});
const graph = [dep('a','b'),dep('b','c'),dep('b','d'),dep('d','e'),dep('c','e'),dep('a','e'),
               {a:'e',b:'a',type:'refs'}];
const make = groups => layoutView({id:'test', order:['a','b','c','d','e'],groups},graph);
const first = make([]);
assert(viewFlowsRight(first));
assert(first.es.some(e => e.undirected && e.raw.includes(6)));
const folded = make([{id:'b',members:['c','d']}]);
assert(viewFlowsRight(folded));
assert.deepEqual([...folded.internal,...folded.es.flatMap(e => e.raw)].sort(),[0,1,2,3,4,5,6]);
assert.throws(() => make([{id:'a',members:['c','d']}]), /cycle/i);
assert.deepEqual(make([]),first);
