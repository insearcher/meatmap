import { createFakePluginHost } from '@get-bb/plugin-sdk/testing';
import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { sdk, recorded } from './okf-fixture.mts';

const dom = new JSDOM('<!doctype html><body></body>', {url:'https://example.invalid/'});
for(const k of ['window','document','navigator','Element','HTMLElement','MutationObserver','Node',
                'HTMLIFrameElement','Event','MouseEvent','MessageEvent','DOMException','getComputedStyle'])
  Object.defineProperty(globalThis,k,{value:dom.window[k],configurable:true,writable:true});
Object.assign(globalThis,{
  ResizeObserver:class {observe(){} disconnect(){}},
  requestAnimationFrame:fn=>setTimeout(fn,1), cancelAnimationFrame:clearTimeout,
});
const {loadPluginApp,renderSlot} = await import('@get-bb/plugin-sdk/testing/app');
const app = await loadPluginApp(()=>import('../app.tsx'));
test.after(()=>dom.window.close());

async function mount(t, fixture?) {
  const {rpc,scope,bound,calls}=await sdk(t,createFakePluginHost,fixture);
  const audit=[];
  let model;
  const invoke=name=>async args=>{
    audit.push({name,args});
    const result=await rpc(name,args);
    if(name==='okfIndex') model=JSON.parse(result.snapshot);
    return result;
  };
  const slot=renderSlot(app.tabs[1],{threadId:scope.threadId,environment:{id:scope.environmentId}},
    {rpc:Object.fromEntries(['projectMap','okfIndex','okfDocument','okfSearch'].map(n=>[n,invoke(n)])),
      openFilePreview:()=>true});
  t.after(()=>slot.lifecycle.unmount());
  const frame=await slot.findByTitle('Meat Map');
  assert.match(frame.srcdoc.slice(0,250),/data-mm-panel data-mm-search data-mm-okf/);
  assert.doesNotMatch(frame.srcdoc.slice(0,250),/data-mm-file-preview/);
  assert.doesNotMatch(frame.srcdoc,/Sample export took/);
  assert.ok(calls.every(x=>x==='index.json'));
  const child=frame.contentWindow;
  // JSDOM does not run sandbox srcdoc. Relay just the browser transport.
  const dispatch=(data,ports,source=child,origin='null')=>
    window.dispatchEvent(new MessageEvent('message',{source,origin,data,ports}));
  const old=model.okf.history[0];
  const msg={type:'mm.document',project:'export',frame:0,id:old.id,revision:old.revision,article:old.article};
  const {port1,port2}=new MessageChannel();
  dispatch({...msg,article:'0'.repeat(64)},[port2]);
  dispatch(msg,[port2],window);
  dispatch(msg,[port2],child,'https://other.invalid');
  port1.close();port2.close();
  assert.equal(audit.filter(x=>x.name==='okfDocument').length,0);
  // Run the packaged reader, including React Flow and the Markdown renderer.
  // JSDOM does not run iframe srcdoc, so relay its events as the mounted frame.
  const reader = new JSDOM(frame.srcdoc, {
    runScripts:'dangerously', pretendToBeVisual:true,
    beforeParse(w) {
      Object.assign(w, {
        postMessage:(data, _target, ports)=>dispatch(data, ports),
        ResizeObserver:class { observe(){} unobserve(){} disconnect(){} },
        matchMedia:()=>({matches:true}),
        DOMMatrixReadOnly:class { m22=1; },
      });
    },
  });
  t.after(()=>reader.window.close());
  const doc = reader.window.document;
  const find = (selector, pattern = /./) => t.waitFor(()=>{
    const node = Array.from(doc.querySelectorAll(selector)).find(e=>pattern.test(e.textContent));
    assert.ok(node, selector + ' ' + pattern);
    return node;
  });
  const button = async pattern => (await find('button',pattern)).click();
  reader.window.MessageChannel = MessageChannel;
  return {find, button, doc, audit, model, old, bound, calls, slot, dispatch};
}

test('fixed BB tab → selected decision → earlier input → current report using the private reply port',async t=>{
  const {find, button, doc, audit, model, old, bound, calls, slot, dispatch} = await mount(t);
  const decision = await find('[data-doc="limit"]');
  assert.equal(calls.filter(s=>s.endsWith('.md')).length,0);
  decision.click();
  await find('[data-selected="limit"]',/60 seconds/);
  await button(/Review inputs/);
  await button(/^Cited edition ·/);
  await find('[role=dialog] article',/42 seconds/);
  assert.equal(doc.querySelector('[role=dialog] article a'),null);
  await button(/^Back to connections/);
  await button(/^Current ·/);
  await find('[data-selected="measure"]',/24 seconds/);
  assert.equal(calls.filter(x=>x.endsWith('.md')).length,3);
  assert.equal(slot.inspection.navigateCalls.length,0);
  const reads=audit.filter(o=>o.name==='okfDocument').map(o=>o.args);
  assert.deepEqual(reads.map(k=>k.id),['limit','measure','measure']);
  assert.deepEqual(reads.map(k=>k.revision),[model.frames[0].nodes[1].revision,old.revision,model.frames[0].nodes[0].revision]);
  assert.ok(reads.every(k=>k.stamp===bound.stamp && !('path' in k) && !('file' in k)));
  const channel=new MessageChannel();
  const answer=new Promise(resolve=>{channel.port1.onmessage=e=>resolve(e.data)});
  dispatch({type:'mm.search',project:'export',frame:0,step:1,query:'24 seconds'},[channel.port2]);
  assert.deepEqual(await answer,{status:'ready',ids:['measure']});
  channel.port1.close();
});

test('a recorded reference opens from the outgoing counter without becoming a dependency', async t => {
  const {find, button, doc} = await mount(t, recorded());
  const counter = await find('[data-doc="measure"] button[data-counter="outgoing"]');
  counter.click();
  const link = await find('[role=dialog] button', /Referenced by · Pilot limit/);
  assert.doesNotMatch(doc.querySelector('[role=dialog]').textContent, /Used by/);
  link.click();
  await find('[data-selected="limit"]',/60 seconds/);
  const incoming = await find('[data-doc="limit"] button[data-counter="incoming"]');
  incoming.click();
  await button(/^Cited edition ·/);
  await find('[role=dialog] article', /42 seconds/);
});
