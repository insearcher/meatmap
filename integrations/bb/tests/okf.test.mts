import { createFakePluginHost } from '@get-bb/plugin-sdk/testing';
import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { createOkfReader } from '../okf-reader.ts';
import { articleTitle, parseIndex, searchScope, articleLimit, limit } from '../snapshot.ts';
import { viewFlowsRight } from '../skills/meatmap/scripts/shared/core/direction.mjs';
import { example, shared, recorded, prepare, key, sdk, sha } from './okf-fixture.mts';

const setup = (f = example(), raw?) => {
  const x = prepare(f,raw);
  return {...x,reader:createOkfReader(x.approval,x.read), stamp:x.approval.stamp};
};
test('shared v3 case, one frame and one arrow, old 42 and current 24 with the original 60 decision', async () => {
  const {reader,stamp,calls,data} = setup(shared());
  const opened = await reader.index();
  assert.equal(opened.status,'ready');
  assert.deepEqual(calls,['index.json']);
  assert.doesNotMatch(opened.snapshot,/42 seconds|24 seconds|60 seconds|\.md|sources\//);
  const model = parseIndex(opened.snapshot), f = model.frames[0];
  assert.equal(model.frames.length,1);
  assert.deepEqual(f.nodes.map(n => n.id),['measure','limit']);
  assert.equal(f.initial,'limit');
  assert.equal(f.sha,data.ref);
  assert.equal(model.okf.history.length,1);
  assert.equal(f.views[0].es.length,1);
  assert.ok(viewFlowsRight(f.views[0]));
  assert.deepEqual(f.graph.map(e=>[e.a,e.b,e.type]),[['measure','limit','uses']]);
  const decision = f.nodes[1], now = f.nodes[0], old = model.okf.history[0];
  assert.equal(decision.freshness,'review');
  assert.equal(decision.okf.decisionDate,'');
  assert.equal(decision.state,undefined);
  assert.deepEqual(decision.okf,data.current[1]);
  assert.equal(articleTitle(model,key(model,decision)),decision.title);
  assert.equal(articleTitle(model,key(model,old)),null);
  const read = ({id,h}) => reader.read({stamp,id,h});
  const result = await read(decision.okf);
  assert.match(result.body,/60 seconds/);
  assert.match(result.body,/Decision time unknown. Rollout unverified/);
  assert.match((await read(decision.okf.links[0])).body,/42 seconds/);
  assert.match((await read(now.okf)).body,/24 seconds/);
  assert.equal(calls.filter(s=>s.endsWith('.md')).length,3);
  assert.equal((await reader.index()).snapshot,opened.snapshot);
});

test('composite fork, join, shortcut, duplicate inputs, opaque keys, unknown roles and free links', async () => {
  const {reader,calls,stamp,data}=setup();
  const result=await reader.index();
  assert.equal(result.status,'ready');
  const model=JSON.parse(result.snapshot), f=model.frames[0];
  assert.deepEqual(f.nodes.map(n=>n.okf), data.current);
  assert.equal(f.views[0].es.length,5);
  assert.equal(f.graph.length,6);
  assert.equal(f.views[0].es.find(e=>e.a==='data'&&e.b==='pick').raw.length,2);
  assert.ok(viewFlowsRight(f.views[0]));
  const opaque=data.current[0];
  assert.equal((await reader.read({stamp,id:opaque.id,h:opaque.h})).body,'Origin Ω.\n');
  assert.equal((await reader.document({stamp,...key(model,f.nodes[0])})).status,'ready');
  assert.equal((await reader.read({stamp,id:'data',h:data.history[0].h})).body,'Old measurement, orange.\r\n');
  assert.ok(calls.every(s=>s==='index.json'||/^bodies\/[0-9a-f]{64}\.md$/.test(s)));
  const q = {project:f.key, frame:0, step:1, query:'orange'};
  assert.equal(searchScope(model,q).length,4);
  calls.length=0;
  assert.deepEqual(await reader.search({...q,stamp}),{status:'ready',ids:[]});
  assert.ok(!calls.includes('bodies/'+data.history[0].body+'.md'));
  assert.deepEqual(await reader.search({...q,stamp, query:'ORIGIN'}),{status:'ready',ids:[f.nodes[0].id]});
});

test('unavailable pins and absent targets never substitute a current article', async () => {
  const fixture=shared();
  fixture.data.history=[];
  const d=fixture.data.current[1];
  d.links.push({id:'outside',role:'input',reason:'unavailable',h:'missing:denied'});
  const {reader,stamp,calls}=setup(fixture);
  const model=JSON.parse((await reader.index()).snapshot);
  assert.equal(model.frames[0].nodes[1].freshness,'missing');
  assert.deepEqual(await reader.read({stamp,id:'measure',h:d.links[0].h}),{status:'unavailable'});
  assert.deepEqual(await reader.read({stamp,id:'outside',h:'missing:denied'}),{status:'unavailable'});
  assert.ok(!calls.some(s=>s.endsWith('.md')));
});

test('reject unexpected fields, wrong fingerprint, wrong source, BOM, duplicate or unreferenced editions', async () => {
  for (const edit of [
    d=>d.schema='meatmap/1', d=>d.projectName='extra',d=>d.ref='bad',
    d=>d.current[0].content='leak',d=>d.current[0].body='../file',
    d=>d.current[1].links[0].path='file',d=>delete d.current[1].state,
    d=>d.current[1].links[0].h='ab',d=>d.recordedAt='2026-02-31T12:30:45Z',
    d=>d.history.push(d.history[0]),d=>d.history.push(d.current[0]),
    d=>d.current.push(d.current[0]),d=>d.current[1].links=[],
  ]) {
    const f=shared();edit(f.data);
    if(f.data.ref==='bad') {
      const fixture=prepare(f);
      assert.equal((await createOkfReader({...fixture.approval,ref:sha('other')},fixture.read).index()).status,'invalid');
    } else assert.equal((await setup(f).reader.index()).status,'invalid',edit.toString());
  }
  const f=shared(), raw=JSON.stringify(f.data);
  for(const s of ['\ufeff'+raw, raw.slice(1), Buffer.from([255])])
    assert.equal((await setup(f,s).reader.index()).status,'invalid');
  const x=setup(f);
  for(const override of [{stamp:sha(raw+'\n')},{project:'different'},{ref:sha('other')}]){
    const reader=createOkfReader({...x.approval,...override},x.read);
    assert.deepEqual(await reader.index(),{status:'stale'});
  }
  x.files.set('index.json',Buffer.alloc(limit+1));
  assert.deepEqual(await x.reader.index(),{status:'large'});
});

test('a cycle refuses the graph, including in the real panel status', async t=>{
  const f=shared(), [a,d]=f.data.current;
  a.links.push({id:d.id,h:d.h,role:'input',reason:'cycle'});
  assert.deepEqual(await setup(f).reader.index(),{status:'cycle'});
  const {rpc,scope}=await sdk(t,createFakePluginHost,f);
  assert.deepEqual(await rpc('projectMap',scope),{status:'cycle'});
});

test('SDK verifies every binding, pair, body and live index, with no path or fallback',async t=>{
  const {rpc,scope,bound,calls,root,fixed}=await sdk(t,createFakePluginHost);
  const state=await rpc('projectMap',scope);
  assert.deepEqual(state,{status:'okf',stamp:bound.stamp});
  const result=await rpc('okfIndex',bound);
  assert.equal(result.status,'ready');
  const model=JSON.parse(result.snapshot);
  const old=model.okf.history[0], now=model.frames[0].nodes[0];
  const q={...bound,...key(model,old)};
  assert.ok(calls.every(x=>x==='index.json'));
  for(const bad of [{path:'x'},{file:'x'},{ref:sha('y')},{hostId:'untrusted'},{folder:'x'},{frame:1}])
    await assert.rejects(rpc('okfDocument',{...q,...bad}));
  for(const bad of [{threadId:'other'},{environmentId:'other'}])
    assert.deepEqual(await rpc('okfDocument',{...q,...bad}),{status:'unavailable'});
  for(const bad of [{stamp:sha('another')},{article:now.article},{id:'limit'},{project:'other'},{revision:now.revision}])
    assert.deepEqual(await rpc('okfDocument',{...q,...bad}),{status:'stale'});
  assert.ok(calls.every(x=>x==='index.json'));
  const read=()=>rpc('okfDocument',q);
  assert.match((await read()).body,/42 seconds/);
  assert.equal(calls.filter(x=>x.endsWith('.md')).length,1);
  const oldPath=join(root,'bodies',old.article+'.md');
  writeFileSync(oldPath,'changed');
  assert.deepEqual(await read(),{status:'invalid'});
  writeFileSync(oldPath,Buffer.alloc(articleLimit+1));
  assert.deepEqual(await read(),{status:'large'});
  unlinkSync(oldPath);
  assert.deepEqual(await read(),{status:'unavailable'});
  assert.match((await rpc('okfDocument',{...bound,...key(model,now)})).body,/24 seconds/);
  writeFileSync(join(root,'index.json'),'{}');
  assert.deepEqual(await read(),{status:'stale'});
  assert.deepEqual(await rpc('projectMap',scope),{status:'broken'});
  fixed.hostId='other';
  assert.deepEqual(await rpc('projectMap',scope),{status:'unavailable'});
});

test('paired sources retain their paths, titles and views without treating a cited input as a dependency', async () => {
  const fixture = recorded();
  const { reader, stamp } = setup(fixture);
  const opened = await reader.index();
  assert.equal(opened.status,'ready');
  const f = parseIndex(opened.snapshot).frames[0];
  assert.deepEqual(f.graph.map(e=>[e.a,e.b,e.type,e.rel]),[['measure','limit','refs','input']]);
  assert.deepEqual(f.nodes[1].uses,[]);
  assert.equal(f.nodes[1].freshness,'current');
  assert.equal(f.nodes[1].short,'Short limit');
  assert.deepEqual(f.paths,fixture.data.recorded.paths);
  assert.equal(f.initial,'measure');
  assert.equal(f.title,'Time budget');
  assert.deepEqual(f.views.map(v=>v.id),['main','sample']);
  assert.ok(f.views.every(view => viewFlowsRight(view)));
  const link = f.nodes[1].okf.links[0];
  assert.match((await reader.read({stamp,id:link.id,h:link.h})).body,/42 seconds/);
});

test('paired snapshots reject mixed, unordered or incomplete data', async () => {
  for (const edit of [
    d=>delete d.recorded,
    d=>delete d.current[1].links[0].type,
    d=>d.current[1].links[0].h='missing:archive',
    d=>d.current[1].links[0].id='absent',
    d=>d.recorded.cards.reverse(),
    d=>d.recorded.views[0].order.reverse(),
    d=>d.recorded.views[1].id='main',
    d=>d.recorded.views[1].order=['absent'],
    d=>d.recorded.initial='absent',
  ]) {
    const fixture = recorded();
    edit(fixture.data);
    assert.equal((await setup(fixture).reader.index()).status,'invalid');
  }
});
