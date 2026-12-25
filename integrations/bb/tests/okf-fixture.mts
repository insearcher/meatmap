import { createHash } from 'node:crypto';
import { readFileSync, mkdirSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { registerPanel } from '../server.ts';

export const sha = data => createHash('sha256').update(data).digest('hex');
const utc = '2026-02-01T10:00:00Z';
export function example() {
  const materials = new Map<string,string>();
  function row(id, text, role = 'Report', title = id) {
    const body = sha(text);
    materials.set('bodies/' + body + '.md', text);
    return { id, title, role, by: '', state: '', decisionDate: '', h: sha('edition:' + text),
      sha256: sha('source:' + text), body, refs: [], links: [] };
  }
  const id = 'test/../x';
  const first = row(id, 'Origin Ω.\n');
  const old = row('data', 'Old measurement, orange.\r\n');
  const now = row('data', 'Fresh measurement, green.');
  const p = row('price','Blue branch');
  const d = row('pick', 'Pilot only.', 'Decision');
  first.refs.push('pick');
  now.links.push({id, h:first.h, role:'input',reason:'baseline'});
  p.links.push({id, h:first.h, role:'input',reason:'same baseline'});
  d.refs.push('data','data','external');
  d.links.push({id:'data', h:old.h, role:'input', reason:'old'},
    {id:'data', h:old.h, role:'input', reason:'repeated'},
    {id:'price', h:p.h, role:'input', reason:'price'},
    {id, h:first.h, role:'input', reason:'shortcut'},
    {id:'price', h:'', role:'input', reason:'free'},
    {id:'pick', h:d.h, role:'unrecognised', reason:'arbitrary'});
  const data = { schema:'meatmap-okf/1', project:'1-demo', ref:sha('ref'), recordedAt:utc,
    current:[first,now,p,d], history:[old] };
  return { data, materials };
}

// A decision and the correction of its pinned input. Bodies are independent of the index.
export function shared() {
  const materials = new Map<string,string>();
  const row = (id, title, role, text) => {
    const body = sha(text);
    materials.set('bodies/' + body + '.md', text);
    return { id, title, role, by: '', state: '', decisionDate: '',
      h: sha('edition:' + text), sha256: sha('source:' + text), body, refs: [], links: [] };
  };
  const old = row('measure', 'Export duration', 'Report', 'Sample export took 42 seconds.');
  const now = row('measure', 'Export duration', 'Report', 'Sample export took 24 seconds.');
  const choice = row('limit', 'Pilot limit', 'Decision',
    'Use 60 seconds. Decision time unknown. Rollout unverified.');
  choice.refs.push(old.id);
  choice.links.push({id: old.id, h: old.h, role: 'input', reason: 'One sample'});
  return {data: {schema:'meatmap-okf/1', project:'export', ref:'a'.repeat(40),
    recordedAt:utc, current:[now,choice], history:[old]}, materials};
}

export function recorded() {
  const fixture = shared(), data = fixture.data;
  data.current[1].links[0].type = 'refs';
  const order = ['measure','limit'];
  data.recorded = {
    title: 'Time budget', initial: 'measure',
    cards: order.map(id => ({ id, short: 'Short '+id, tiny: id, freshness: 'current' })),
    views: [{id:'main',title:'Full map',order}, {id:'sample',title:'Sample',order:['measure']}],
    paths: [{id:'reason',tag:'Time',title:'Why?',members:order}],
  };
  return fixture;
}

export function prepare({data,materials}, raw=JSON.stringify(data)) {
  const files = new Map(materials);
  files.set('index.json',raw);
  const approval = { project:data.project, ref:data.ref, stamp:sha(raw) };
  const calls:string[] = [];
  const read = async name => {
    calls.push(name);
    if (!files.has(name)) throw Error('private storage detail');
    const text = files.get(name);
    return Buffer.from(text);
  };
  return {data,files,calls,approval,read};
}
export function writeFixture(folder, {files}) {
  mkdirSync(join(folder,'bodies'), {recursive:true});
  for (const [name,text] of files) writeFileSync(join(folder,name),text);
}
export function key(model,n) {
  return {project:model.frames[0].key, frame:0, id:n.id, revision:n.revision, article:n.article};
}
export async function sdk(t, createFakePluginHost, fixture=shared()) {
  const prepared = prepare(fixture);
  const storage = mkdtempSync(join(tmpdir(),'bound-'));
  t.after(()=>rmSync(storage,{recursive:true,force:true}));
  const folder='approved', root=join(storage,folder);
  writeFixture(root,prepared);
  const scope={threadId:'thr_lab', environmentId:'env_lab'};
  const fixed={hostId:'test_host', projectId:'test_project'};
  const calls:string[]=[];
  const {bb,harness}=createFakePluginHost({
    pluginId:'meatmap',
    sdk:{
      threads:{
        get:async()=>({id:scope.threadId, environmentId:scope.environmentId, projectId:fixed.projectId}),
        storageLocation:async()=>({hostId:fixed.hostId, storageRootPath:storage}),
      },
      environments:{get:async()=>({id:scope.environmentId,...fixed})},
      files:{read: async ({hostId,rootPath,path})=>{
        if(hostId!==fixed.hostId || rootPath!==storage || !path.startsWith(root+'/'))
          throw Error('Unexpected read');
        calls.push(path.slice(root.length+1));
        const raw=readFileSync(path);
        return {content:raw.toString(),contentEncoding:'utf8',path,sizeBytes:raw.length,sha256:sha(raw)};
      }},
    },
  });
  t.after(()=>harness.lifecycle.dispose());
  await registerPanel(bb,{...scope,...fixed,folder,approval:prepared.approval});
  const rpc=(name,args)=>harness.behavior.callRpc(name,args);
  const bound={...scope,stamp:prepared.approval.stamp};
  return {rpc,bound,scope,calls,root,fixed,harness};
}
