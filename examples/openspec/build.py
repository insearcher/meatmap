"""Generate ordinary Meat Map documents from the reviewed, pinned data."""
import json, sys, hashlib
from pathlib import Path
from urllib.parse import quote

here=Path(__file__).resolve().parent
raw=(here/'inputs.json').read_bytes()
if hashlib.sha256(raw).hexdigest() != 'c24a851384495aae3595a5b3f00262f53462fb6a44d4aca7e79afe9d4faf56a2':
    raise SystemExit('Source needed. Recheck the reviewed inputs.')
data=json.loads(raw)
sha=data['sha']
base='https://github.com/Fission-AI/OpenSpec'
repo=f'{base}/blob/{sha}/'
tree=f'{base}/tree/{sha}/openspec'
switch=base+'/commit/59bfb27a7607ebde62959a9dcbc2f563662c04ad'
archive=base+'/commit/ebdd9a5314d6584980bd8619c6a0d800a1c0e634'
p1,p2=(base+'/pull/'+str(n) for n in (1511,2128))
def url(k):
 e=data['excerpts'][k]
 return repo+e['path']+('' if k=='config' else '?plain=1')+'#L'+str(e['start'])+('-L'+str(e['end']) if e['end']!=e['start'] else '')
def source(k):
 e=data['excerpts'][k]
 return f"""[Open {e['path'].split('/')[-1]} on GitHub]({url(k)}) · `{sha[:8]}` · Git blob `{e['blob'][:12]}`

~~~text
{e['text']}
~~~

The saved lines are available offline. GitHub needs a connection."""
def ref(k,label): return dict(id=k,title=label,resource=url(k))
def pack(head,title,body=''):
 return '---\n'+''.join(k+': '+json.dumps(v,ensure_ascii=False,separators=(',',':'))+'\n' for k,v in head.items())+'---\n# '+title+'\n\n'+body.strip()+'\n'
def edge(a,rel,why): return {'from':a,'rel':rel,'why':why}
def nav(a,why): return edge(a,'section',why)
def support(a,why): return edge(a,'supports',why)
def route(i,tag,title,members): return dict(id=i,tag=tag,title=title,members=members.split())
dest=Path(sys.argv[1])
mode=sys.argv[2] if len(sys.argv)>2 else 'route'
if mode not in ('route','atlas','pilot','gap'):
    raise SystemExit('Expected route, atlas, pilot or gap.')
dest.mkdir(parents=True)
(dest/'docs').mkdir()
(dest/'views').mkdir()
order=[];groups=[];paths=[]
def doc(i,role,title,short,body,links=(),**kwargs):
 h=dict(id=i,role=role,by='Meat Map case notes',origin='reconstructed',short=short)
 if role=='report': h.update(textKind='summary',state='done')
 if links:h['links']=links
 h.update(kwargs)
 order.append(i)
 (dest/'docs'/(i+'.md')).write_text(pack(h,title,body))
def group(i,members): groups.append(dict(id=i,members=members.split() if isinstance(members,str) else members))
pilot=mode=='pilot'
gap=mode=='gap'
atlas=mode=='atlas'
title='OpenSpec · Review the patch' if not atlas else 'OpenSpec · File index'
(docroot:=dest/'project.md').write_text(pack(dict(schema='meatmap/1',id='openspec-'+('index' if atlas else 'codex'),origin='reconstructed'),title))
doc('patch','synthesis','Should we move Codex skills back?','Codex change',f"""## Your review

A patch would move OpenSpec’s Codex skills back to `.codex/skills/`. Would you accept it at [revision {sha[:8]}]({tree})?

Show the evidence. What should the next reviewer check before migrating an existing project?

{'Start with the available source records.' if pilot else 'On the map, select **Two requirements** to compare the paths. Then check **Codex in config.ts** and **Change history** before reading **Review note**.'}

This is a hypothetical patch. The records come from OpenSpec. Saved lines work offline. GitHub links need a connection.

Independent example · [OpenSpec]({tree}) · MIT · see **Sources and rights**.""",origin='example',links=[nav('paths','The Codex change includes a delta for ai-tool-paths.')] if mode=='route' else [])
if not pilot:
 doc('scope','report','What did the Codex proposal cover?','Codex proposal',f"""The proposal for `make-codex-skills-only` explicitly names **ai-tool-paths** and three other capabilities. That makes its archived scenario relevant to this review.[^scope]

## Proposal · lines 18–22

{source('scope')}

The scope of a proposal alone cannot establish what this version writes.""",[nav('patch','Read the scope of the change in its archived proposal.')],citations=[ref('scope','Codex proposal · lines 18–22')])
doc('delta' ,'report','The archived change','Archived requirement',f"""In the archived change `make-codex-skills-only`, the scenario names `.codex/skills/`.[^delta]

## Lines 3–9

{source('delta')}""",[nav('patch','Inspect the archived scenario.')] if pilot else [edge('scope','refs','The proposal names ai-tool-paths. This is its Codex requirement in the same change folder.')],citations=[ref('delta','Archive · lines 3–9')])
doc('spec','report','The project specification','Main requirement',f"""At the same revision, the main specification requires writes under `.agents/skills/`. It gives the older path a role in detection and migration.[^spec]

## Lines 166–173

{source('spec')}""",[nav('patch','Read the current specification under the same heading.')],citations=[ref('spec','Specification · lines 166–173')])
if not pilot:
 doc('compare','synthesis','Two requirements, one heading','Two requirements',f"""## Compare the paths

Both files say **Codex skills path is the supported Codex integration path**. Both come from [OpenSpec {sha[:8]}]({tree}).

| File | Write skills under |
| --- | --- |
| [Archived change]({url('delta')}) | `.codex/skills/` |
| [Main spec]({url('spec')}) | `.agents/skills/` |

The archive preserves the earlier wording. The main spec also names the old path. Read line 173 to find out why.

Select **Codex proposal** to check the scope. Read **Archived requirement** and **Main requirement** for the saved lines. Return to **Codex change** for the code and **Change history**.""",[support('delta','The archived scenario explicitly allows writes under .codex.'),support('spec','The maintained scenario assigns different jobs to the two roots.')])
 group('compare','scope delta spec')
doc('change','report','What changed in August?','The August change',f"""On **5 August 2026**, [PR #1511]({p1}) changed 22 files. Its author described a successful setup that could leave Codex unable to find the generated skills.

The [merged diff]({switch}) changes the Codex entry in `src/core/config.ts`. The write root moves from `.codex` to `.agents`. The old directory stays in the detection list.

The author describes writing replacements first and preserving material user edits. That is a design intention. A particular upgrade needs its own check.

PR text can change. The diff is fixed at `59bfb27a`. GitHub needs a connection.""",[nav('patch','Look up the change that affected discovery and writes.')])
doc('filing','report','When was the old text filed?','The October archive',f"""The folder says **19 October 2026**. [PR #2128]({p2}) still lists `make-codex-skills-only` among changes left for later in its description.

Inspect [the merged files]({archive}) from **30 October**. The old file moved into the archive. The main specification acquired the shared root. The final diff resolves the discrepancy in the PR description.

The directory name and the filing date tell us little about when writes changed. See [the August diff]({switch}). GitHub needs a connection.""",[nav('patch','Check the filing date independently of the configuration change.')])
if not pilot:
 doc('timeline','synthesis','Which date explains the change?','Change history',f"""The [August implementation]({switch}) changed the root. The [October archive]({archive}) put earlier wording into a dated folder. Sorting folders by date would put the old rule last.

For a new review, check the diff of the affected setting and then the role of each document at the target revision.""",[support('change','The August diff records the implementation change.'),support('filing','The October diff establishes when the older text entered the archive.')])
 group('timeline','change filing')
if not gap:
 doc('config','report','What does OpenSpec configure?','Codex in config.ts',f"""## Read line 95

`skillsDir` is **.agents**. The old root is in `legacySkillsDirs`. Both appear in `detectionPaths`.[^config]

{source('config')}

Finding a string in a list of detection paths does not tell you where files are written.""",[nav('patch','Compare the write root and the paths used to detect existing skills.')],citations=[ref('config','config.ts · line 95')])
if not pilot:
 inputs=[support('compare','The main scenario explicitly separates writing and legacy detection.'),support('timeline','The change addressed discovery before the old requirement was archived.')]
 if not gap: inputs.append(support('config','The configured write root independently agrees with the maintained requirement.'))
 missing='Can we verify the write root in this build?'
 doc('review','synthesis','What should the reviewer say?','Review note',('## Evidence gap\n\n'+missing+' **Source needed.**\n\nWithhold the recommendation. Recover the Codex entry at the pinned revision and compare it with the specification.' if gap else f"""## Hand this over

**Decline the move back.** Keep `.agents/skills/` for OpenSpec’s Codex integration at `{sha[:8]}`.

The [main scenario]({url('spec')}) specifies that target. The [Codex entry]({url('config')}) sets it as the write root. Detecting an old directory lets OpenSpec find an earlier install.

[The August change]({switch}) explains the discovery risk. The [archive]({archive}) explains why the older wording is still searchable.

**Before migrating**, verify that the old install is detected and that local edits survive. Pass on the revision, both source links and this open check."""),
 inputs,**({'openQuestions':[dict(id='lost',question=missing,reason='Restore line 95 from the selected source and verify the blob.')] } if gap else {}))
 q='Will this project keep its edited skills?'
 doc('test','question','What still needs a migration test?','Migration check',f"""{q} **Source needed.**

[Line 173]({url('spec')}) gives the expected behavior. [The implementation change]({switch}) describes the cleanup rule. We have no before-and-after files from your project.

## Next check

With permission, use a disposable copy. Record one untouched generated skill, one edited skill and one custom file. Check legacy detection, compare replacements and confirm the edits survive cleanup. Stop if anything is missing.

No installation was changed for this example.""",[edge('review','follows','Static evidence leaves the outcome on an existing project open.')],openQuestions=[dict(id='migration',question=q,reason='Compare the before and after files on a disposable, approved fixture. Record the version and the discovery result.')])
 paths=[route('codex','Patch','Would you accept the move back?', 'patch scope delta spec compare change filing timeline '+('' if gap else 'config ')+'review test'),route('why','History','Which date explains the change?','patch change filing timeline review'),route('migration','Upgrade','What could still go wrong during migration?','spec change review test')]
else: paths=[route('codex','Patch','Would you accept the move back?','patch delta spec change filing config')]
doc('rights','topic','Sources and rights','Sources and rights',f"""Independent reading exercise. No affiliation or endorsement is implied. AI assisted with selection, summaries and checks. The patch is fictional.

[OpenSpec]({tree}) · `{sha}`. The saved excerpts and one configuration line come from the GitHub archive. The input check compared file sizes and Git blob IDs with the pinned tree. This is separate from the reader’s local Git citation feature. Links to GitHub need a connection.

[OpenSpec license]({repo}LICENSE)

{data['license'].strip()}""",[nav('patch','Check attribution, source selection and reuse terms.')])
if gap:
 for name,old,new in [('patch','Then check **Codex in config.ts** and **Change history** before reading **Review note**.','The current configuration record is missing. Open **Review note** to see how to recover it.'),('compare','Return to **Codex change** for the code and **Change history**.','The current code excerpt is unavailable in this test edition.'),('rights','The saved excerpts and one configuration line come','The saved excerpts come')]:
  path=dest/f'docs/{name}.md'
  path.write_text(path.read_text().replace(old,new))
if mode in ('atlas','gap'):
 nested=groups
 members=[n for n in order if n not in ('review','rights')]
 groups=[]
 group('review',members)
 (dest/'views/review.md').write_text(pack(dict(id='review',initial='patch',order=[n for n in order if n!='rights'],groups=nested),'Review the patch'))
if mode=='atlas':
 doc('inventory','synthesis','What is in this snapshot?','664 Markdown files',f"""## Find a branch

The [OpenSpec tree]({tree}) contains **664 Markdown files** under `openspec/` (3,148,763 bytes). Look for `ai-tool-paths` in Map contents. Follow **Codex change** for the worked example.

The index covers 468 archived files in 113 changes, 42 other change files, 48 specs, 63 initiative files, 38 work files and 5 explorations. Three Markdown excerpts are saved here. The other 661 are links only. Code and PRs sit outside that count.

Each path has its own card. Use Overview to group them. GitHub links require a connection.""",[nav('patch','Locate the selected evidence in the wider collection.')])
 for key,label in [('specs','Main specs'),('changes','Other changes'),('archive','Archived changes'),('initiatives','Initiatives'),('work','Work'),('explorations','Explorations')]:
  items=[(n,x) for n,x in enumerate(data['files'],1) if x['role']==key]
  sec='dir-'+key
  rows=[];ids=[]
  for n,x in items:
   p=x['path']; path=quote(p,safe='/'); text=p.removeprefix('openspec/').removeprefix('changes/archive/').removeprefix(key+'/')
   row=f"[{text}]({repo}{path})"+(' · saved excerpt' if x['path'] in [data['excerpts'][k]['path'] for k in ('delta','spec','scope')] else '')
   rows.append('- '+row)
  doc(sec,'synthesis',f'{label} · {len(items)} files',label,'OpenSpec · '+sha[:8]+'. GitHub links need a connection.\n\n'+'Open the file cards to inspect paths.',[nav('inventory','Browse the '+label.lower()+' directory.')])
  if atlas:
   for (n,x),row in zip(items,rows):
    i=f'file-{n:03}'; ids.append(i)
    p=x['path']; short='/'.join(p.split('/')[-2:]) if key!='archive' else p.split('/')[3][11:]+' · '+p.split('/')[-1]
    doc(i,'topic',p,short[:60],f"{row}\n\n{x['bytes']} bytes · Git blob `{x['blob']}` · directory entry · OpenSpec `{sha[:8]}`. GitHub requires a connection.",[nav(sec,'File listed in the pinned tree.')])
   group(sec,ids)

if mode=='route':
 from collections import defaultdict
 from itertools import groupby
 def fold(i,ids,subgroups):
  assert i in ids
  (dest/f'views/{i}.md').write_text(pack(dict(id=i,initial=i,order=ids,groups=subgroups),titles[i]))
  return dict(id=i,members=[k for k in ids if k!=i])
 titles={'patch':'Codex change','paths':'ai-tool-paths','corpus':'OpenSpec · 664 files'}
 branch=[n for n in order if n!='rights']
 inner=fold('patch',branch,groups)
 files=[x['path'] for x in data['files']]
 seen={e['path'] for k,e in data['excerpts'].items() if k!='config'}
 def link(p,label):
  assert p not in seen,p
  seen.add(p)
  return f'[{label}]({repo}{quote(p,safe="/")})'
 other=[p for p in files if '/specs/ai-tool-paths/' in p and p not in seen]
 assert len(other)==7
 rest='\n'.join('- '+link(p,p.split('/')[3]) for p in other)
 doc('paths','synthesis','Which change touches ai-tool-paths?','ai-tool-paths',f"""## Eleven files, one topic

One main specification, nine archived changes and one change outside the archive share this path. Select **Codex change** to inspect the proposal and compare the two requirements.

Two tempting leads deserve a separate check. **Generic agents** covers another target. **Shared skills draft** covers a wider proposal.

## Seven more archived changes

These files also contain `specs/ai-tool-paths/spec.md`. A shared path tells us where to look. It does not show that one change caused another. GitHub links require a connection.

{rest}""",[nav('corpus','Group the main specification with every change that has the same capability path.')])
 doc('generic','report','Which tool does the shared target describe?','Generic agents',f"""The archived `add-init-agents-target` change names the vendor-neutral `agents` target. A matching folder alone cannot establish what the separate Codex entry writes.[^vendor]

## Shared target · lines 5–12

{source('vendor')}""",[nav('paths','The archive has a separate change for the generic target.')],citations=[ref('vendor','Shared target · lines 5–12')])
 doc('pending','report','How wide is the proposed change?','Shared skills draft',f"""A change outside the archive proposes one shared folder for every tool with a skills directory. Read this as a proposal. To establish current Codex behavior, inspect the maintained scenario and code.[^trial]

## Proposed change · lines 3–5

{source('trial')}""",[nav('paths','Compare the scope of the unarchived proposal under the same topic.')],citations=[ref('trial','Shared skills proposal · lines 3–5')])
 topical=['paths','generic','pending']+branch
 families=[fold('paths',topical,[inner])]
 doc('corpus','synthesis','OpenSpec in 664 Markdown files','OpenSpec · 664 files',f"""## Find a topic

A patch changes where Codex skills go. Start with **ai-tool-paths**. Open **Codex change**, then **Two requirements**. Use the group path above the graph to return.

[OpenSpec {sha[:8]}]({tree}) · 48 main specifications · 510 change files, including 468 in 113 archived changes · 106 initiative, work and exploration files.

## How to read the index

The other capability files are under **More specs**. Proposals, designs and task lists are under **Change records**. The remaining files are under **Project notes**.

All paths are indexed once. Five Markdown excerpts and one config line are saved. The other 659 Markdown files are links only. GitHub needs a connection.

The source is 3,148,763 bytes of Markdown. Cards collect related files. Only the Codex review follows evidence to a recommendation.""")
 parts={k:defaultdict(list) for k in ('catalog','changes','notes')}
 for p in files:
  if p in seen:continue
  t=p.split('/')
  if '/specs/' in p:
   area=t[-2]
   key=('Command line' if area.startswith('cli-') else 'Workflow skills' if area.startswith('opsx-') else 'Schemas and presets' if area.startswith(('schema','preset')) else 'Other capabilities')
   parts['catalog'][key].append(p)
  elif t[1]=='changes':
   period=t[3][:7] if t[2]=='archive' else 'Outside the archive'
   parts['changes'][period].append(p)
  else:
   parts['notes'][{'initiatives':'Initiative','work':'Work','explorations':'Explorations'}[t[1]]].append(p)
 for key,label,what in [('catalog','More specs','Main specifications and change files grouped by capability. Some changes have no matching file in the main specs. Find the worked example under **ai-tool-paths**.'),('changes','Change records','Proposals, designs and tasks grouped by archive folder month or location outside it. Dates in folder names are labels. The Codex proposal is on the worked branch.'),('notes','Project notes','Initiative, work and exploration files grouped by source folder.')]:
  members=[]
  entries=parts[key]
  doc(key,'synthesis',f'{label} · {sum(map(len,entries.values()))} files',label,what+'\n\nUse Map contents to search for a folder name. These are links only. GitHub needs a connection.',[nav('corpus','Browse '+label.lower()+' by file path.')])
  for bucket,rows in entries.items():
   split=sorted(rows,key=lambda x:(x.split('/')[-2],0 if x.startswith('openspec/specs/') else 1,x)) if key=='catalog' else sorted(rows)
   chunks=[split[a:a+32] for a in range(0,len(split),32)]
   for part,chunk in enumerate(chunks,1):
    i=key+'-'+str(len(members)+1)
    members.append(i)
    sub=bucket+(' · '+str(part) if len(chunks)>1 else '')
    body='File index · `'+sha[:8]+'`. GitHub links require a connection.\n'
    def groupname(p):
     q=p.split('/')
     if key=='catalog':return q[-2]
     if key=='changes':return q[3] if q[2]=='archive' else q[2]
     return q[2] if len(q)>3 else q[1]
    for name,pages in groupby(chunk,key=groupname):
     body+='\n## '+name+'\n\n'
     for path in pages:
      t=path.split('/')
      if key=='catalog':
       caption='Main specification' if t[1]=='specs' else ('Archive · '+t[3] if t[2]=='archive' else 'Change · '+t[2])
      else:caption=path.split('/'+name+'/',1)[-1]
      body+='- '+link(path,caption)+'\n'
    doc(i,'topic',sub+f' · {len(chunk)} files',sub,body,[nav(key,'Files selected by directory and capability name.')])
  families.append(dict(id=key,members=members))
 assert seen==set(files)
 order=['corpus']+topical+[i for i in order if i not in ('corpus',*topical)]
 groups=[fold('corpus',[i for i in order if i!='rights'],families)]
 paths.append(route('explore','Find Codex','Which change should I inspect?','corpus paths patch scope delta spec compare change filing timeline config review test'))
 (dest/'docs/rights.md').write_text((dest/'docs/rights.md').read_text().replace('"from":"patch"','"from":"corpus"'))
if pilot:
 group('patch',[n for n in order if n not in ('patch','rights')])
 for name in ['spec','delta','config','change','filing']:
  path=dest/f'docs/{name}.md'
  head,body=path.read_text().split('\n---\n')
  h={k:json.loads(v) for k,v in (line.split(': ',1) for line in head.splitlines()[1:])}
  h.update(role='topic',links=[nav('patch','Source record for this exercise.')])
  h.pop('textKind',None)
  h.pop('state',None)
  h.pop('citations',None)
  heading,body=body.split('\n',1)
  path.write_text(pack(h,heading[2:],body))
 for name in ['spec','delta','config']:
  path=dest/f'docs/{name}.md'
  text=path.read_text()
  head,body=text.split('\n---\n')
  path.write_text(head+'\n---\n'+body.split('\n')[0]+'\n\n'+source(name)+'\n')
 for name,link1,link2,heading in [('change',p1,switch,'August record'),('filing',p2,archive,'October record')]:
  path=dest/f'docs/{name}.md'
  head=path.read_text().split('\n---\n')[0]
  path.write_text(head+'\n---\n# '+heading+'\n\n[Pull request]('+link1+') · [Merged diff]('+link2+'). GitHub needs a connection.\n')
(dest/'views/main.md').write_text(pack(dict(id='main',initial='corpus' if mode=='route' else 'patch',order=order,groups=groups,paths=paths),title))
print(mode,len(order),'nodes')
