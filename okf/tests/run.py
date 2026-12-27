"""Fresh directories only. Synthetic transport is strict, no network in this suite."""
import argparse
import json
import os
from pathlib import Path
import shutil
import sys
import subprocess
import tempfile
from unittest.mock import patch

BASE = Path(__file__).resolve().parents[1]
sys.path.insert(0,str(BASE))
import build
import sources as s


def save(path, obj):
    path.write_text(json.dumps(obj,ensure_ascii=False)+'\n')


def tree(folder):
    return {f.relative_to(folder).as_posix():(f.read_bytes(),f.stat().st_mtime_ns)
            for f in folder.rglob('*') if f.is_file()}


def frame(out):
    html=(out/'index.html').read_text()
    data=html.split('<script type="application/json" id="graph-data">')[1].split('</script>')[0]
    return json.loads(data)['frames'][0]


def check_lab(tmp, renderer):
    out=tmp/'site'
    src=tmp/'garden'
    shutil.copytree(BASE/'examples/workshop',src)
    wiki=src/'wiki'
    entry=wiki/'check.md'
    passed=[]
    def publish(value, keep=True, cache=None, target=out):
        return build.build(str(value),target,renderer,keep,cache)
    def denied(name,reason,value,cache=None,target=out):
        old=tree(target)
        try:
            publish(value,cache=cache,target=target)
        except s.Error as exc:
            assert reason in str(exc),(reason,str(exc))
        else:
            raise AssertionError(name+' accepted')
        assert tree(target)==old,name+' changed output'
        passed.append(name)
    original=tree(src)
    m=publish(src)
    assert (m['documents'],m['links'],m['changed'])==(4,3,True)
    f=frame(out)
    assert [n['id'] for n in f['nodes']]==['index','jobs','check','filament']
    assert {(e['a'],e['b']) for e in f['graph']}=={('index','jobs'),('jobs','check'),('index','filament')}
    assert str(tmp) not in (out/'index.html').read_text() and original==tree(src)
    passed.append('local-order-id-parent')
    first=tree(out)
    assert not publish(src)['changed'] and first==tree(out)
    edit=entry.read_text().replace('12 minutes','18 minutes')
    entry.write_text(edit)
    assert publish(src)['changed'] and '18 minutes' in (out/'index.html').read_text()
    assert '12 minutes' not in (out/'index.html').read_text()
    assert publish(wiki/'index.md',target=tmp/'folder')['documents']==4
    assert (tmp/'folder'/'project'/'docs'/'index.md').is_file()
    assert not publish(src)['changed']
    passed.extend(['repeat-bytes-and-mtime','author-update','index-path'])
    entry.unlink()
    denied('missing-listed-document','missing index target wiki/check.md',src)
    entry.write_text(edit.replace('jobs','missing'))
    denied('orphan','missing or ambiguous parent',src)
    entry.write_text(edit.replace('jobs','check'))
    denied('self-parent','unknown parent',src)
    queue=wiki/'queue.md'
    saved=queue.read_text()
    queue.write_text(saved.replace('x-id: jobs','x-id: jobs\nx-nsz-parent: check'))
    entry.write_text(edit)
    denied('parent-cycle','cyclic parent',src)
    queue.write_text(saved)
    entry.write_text(edit.replace('type: Question','type: Question\nx-id: jobs'))
    denied('id-collision','duplicate id',src)
    entry.write_text(edit.replace('type: Question','type: Question\ntype: Topic'))
    denied('duplicate-header','duplicate YAML',src)
    entry.write_text(edit)
    (wiki/'alias.md').symlink_to(entry)
    denied('symlink','symlinks',src)
    (wiki/'alias.md').unlink()
    (wiki/'index.md').rename(wiki/'vanished')
    denied('missing-index','select one OKF root',src)
    (wiki/'vanished').rename(wiki/'index.md')
    # Preserve a manually edited output and refuse to take ownership of an unrelated folder.
    (out/'project/docs/jobs.md').write_text('local edit')
    denied('modified-output','modified',src)
    shutil.rmtree(out)
    out.mkdir()
    (out/'unrelated').write_text('other file')
    denied('foreign-output','new or previously built',src)
    shutil.rmtree(out)

    catalog=tmp/'catalog/library/map'
    catalog.mkdir(parents=True)
    (catalog/'index.md').write_text('---\nokf_version: "0.3"\n---\n# Catalog\n\n* [Manual](manual.md)\n')
    repo='example-owner/manual'
    rev,other='a'*40,'b'*40
    remote={'wiki/index.md':'---\nokf_version: "0.3"\n---\n# Manual\n\n* [Leaf](leaf.md)\n',
            'wiki/leaf.md':'---\ntype: Guide\n---\n# Leaf\n\nOnly the pinned text.\n'}
    files={p:[s.git_oid('blob',b.encode()),len(b.encode()),'100644'] for p,b in remote.items()}
    oid=s.tree_oid(files)
    row={'sha':rev,'tree':oid,'files':files,'docs':remote}
    card='''---
type: Wiki
title: External manual
x-nsz-repository: https://github.com/example-owner/manual
x-nsz-root: wiki/
---
# External manual

[Manual](https://github.com/example-owner/manual/blob/main/wiki/index.md)
[Other](https://github.com/nonselected/ignored/blob/main/wiki/index.md)
'''
    pointer=catalog/'manual.md'
    pointer.write_text(card)
    settings={'format':1,'sources':[{'name':'shelf','local':'catalog'},
                                   {'name':'book','github':repo,'commit':rev,'root':'wiki'}]}
    descriptor,cache=tmp/'example.json',tmp/'input.json'
    save(descriptor,settings)
    save(cache,{repo:row})
    with patch.object(s,'get',side_effect=AssertionError('unexpected network')):
        single=publish(tmp/'catalog',keep=False)
        assert single['documents']==2 and single['warnings']==1 and not (out/'project').exists()
        passed.append('no-crawl')
        m=publish(descriptor,cache=cache)
        assert m['documents']==4 and m['links']==3
        assert [(e['a'],e['b']) for e in frame(out)['graph'] if e['rel']=='refs']==[('shelf-manual','book-index')]
        assert '/blob/'+rev+'/wiki/index.md' in (out/'project/docs/shelf-manual.md').read_text()
        assert 'nonselected/ignored/blob/main/' in (out/'project/docs/shelf-manual.md').read_text()
        passed.append('library-map-wiki-allowlist')
        pointer.write_text(card.replace('/main/', '/'+other+'/'))
        denied('wrong-card-pin','pinned Wiki mismatch',descriptor,cache)
        pointer.write_text(card)
        save(cache,{repo:{**row,'sha':other}})
        denied('new-head-instead-of-pin','pinned commit mismatch',descriptor,cache)
        save(cache,{repo:{**row,'docs':{**remote,'wiki/leaf.md':'edited'}}})
        denied('corrupt-blob','blob mismatch',descriptor,cache)
        save(cache,{repo:{**row,'tree':other}})
        denied('corrupt-tree','tree mismatch',descriptor,cache)
        save(cache,{repo:{**row,'docs':{}}})
        denied('missing-file','missing document',descriptor,cache)
        save(cache,{})
        denied('missing-repository','missing in offline snapshot',descriptor,cache)
        save(descriptor,{'format':1,'sources':[settings['sources'][0],{'name':'book','github':repo}]})
        denied('unversioned-external','full lowercase',descriptor,cache)
        save(descriptor,settings)

    # A transport double tests the commit and raw URL sequence without a server.
    base='https://api.github.com/repos/'+repo
    commit=base+'/commits/'+rev
    listing=base+'/git/trees/'+oid+'?recursive=1'
    payload={commit:json.dumps({'sha':rev,'commit':{'tree':{'sha':oid}}}).encode(),
             listing:json.dumps({'sha':oid,'truncated':False,'tree':[
                 dict(type='blob',path=p,sha=v[0],size=v[1],mode=v[2]) for p,v in files.items()]}).encode()}
    payload.update({'https://raw.githubusercontent.com/'+repo+'/'+rev+'/'+p:b.encode() for p,b in remote.items()})
    calls=[]
    def get(url,*args):
        calls.append(url)
        return payload[url]
    with patch.object(s,'get',get):
        assert not publish(descriptor)['changed']
        assert calls==list(payload),calls
        passed.append('only-pinned-public-urls')
        payload[commit]=json.dumps({'sha':other,'commit':{'tree':{'sha':oid}}}).encode()
        denied('api-wrong-commit','GitHub commit mismatch',descriptor)
    with patch.object(s,'get',side_effect=s.Error('public source unavailable (404)')) as mock:
        denied('api-404','unavailable',descriptor)
        assert mock.call_count==1 and mock.call_args.args==(commit,)
    build.run_node(BASE/'tests/layout.mjs',renderer)
    passed.extend(['chain-shortcut-fork-join','reciprocal-context','cycle-on-fold','reopen-group'])
    # Two distinct top-level sources must not silently collapse records.
    assert frame(out)['initial']=='shelf-index'
    catalog=BASE/'examples/multiple'
    dest=tmp/'catalog-out'
    remote_build=publish(catalog/'sources.json',cache=catalog/'snapshot.json',target=dest)
    assert (remote_build['documents'],remote_build['links'],remote_build['warnings'])==(4,3,0)
    assert [(e['a'],e['b']) for e in frame(dest)['graph'] if e['rel']=='refs']==[('desk-manual','guide-index')]
    assert not publish(catalog/'sources.json',cache=catalog/'snapshot.json',target=dest)['changed']
    passed.append('portable-multiple-repositories')

    demo = tmp/'source-case'
    shutil.copytree(BASE/'examples/workshop',demo)
    page = demo/'wiki/check.md'
    sample = page.read_text().replace('type: Question', '''type: Question
sources:
  - id: timing
    title: Workshop timings
    resource: https://example.org/timings
    match: false
    x-repository: do-not-import
  - resource: All operators on the morning shift
x-open-questions:
  - id: reason
    status: source-needed
    question: Who chose the interval?
    reason: No log identifies the author.''') + '\nUse the recorded timings.[^timing]\n'
    page.write_text(sample)
    publish(demo)
    note = next(n for n in frame(out)['nodes'] if n['id']=='check')
    assert note['citations'] == [dict(id='timing', title='Workshop timings', resource='https://example.org/timings'),
                                 dict(resource='All operators on the morning shift')]
    assert note['openQuestions']==[dict(id='reason',question='Who chose the interval?',
                                         reason='No log identifies the author.')]
    assert '[^timing]' in note['body'] and 'do-not-import' not in (out/'index.html').read_text()
    assert frame(out)['graph']==f['graph']
    passed.append('source-attribution-and-visible-gap')
    page.write_text(sample+'\n`[^inline]` and \\[^escaped]\n\n```\n[^fenced]\n```\n\n| Key |\n| --- |\n| [^gap] |\n')
    assert publish(demo)['warnings']==1
    assert s.load(out/'report.json')['warnings']==['missing citation in local/wiki/check.md: gap']
    passed.append('missing-citation-in-table')
    page.write_text(sample.replace('  - resource:', '  - id: timing\n    resource:'))
    denied('duplicate-citation','duplicate source id',demo)
    page.write_text(sample.replace('status: source-needed', 'status: verified'))
    denied('unrecognized-question-status','unsupported open question status',demo)
    page.write_text(sample)
    old = tree(out)
    try:
        build.build(str(demo),out,renderer,citation_policy=tmp/'unavailable.json')
    except s.Error as exc:
        assert 'Cannot verify citations' in str(exc) and tree(out)==old
    else:
        raise AssertionError('missing policy accepted')
    passed.append('failed-citation-check-preserves-site')
    # Keep authored evidence links separate from both hierarchy and prose.
    case = tmp/'notes'
    shutil.copytree(BASE/'examples/workshop', case)
    config, target = tmp/'review.json', tmp/'review'
    reason = 'The queue requires a test print before the first batch.'
    inputs = [dict(rel='supports', **{'from':'jobs'}, why=reason),
              dict(rel='supports', **{'from':'filament'}, why='Record the spool used for the test.')]
    page = dict(origin='reconstructed', state='done', textKind='summary', links=inputs)
    settings = dict(format=1, sources=[dict(name='trial',local='notes/wiki')],
                    pages={'trial/check.md':page})
    save(config, settings)

    def verify(exit_code):
        before = tree(target) if target.exists() else None
        result = subprocess.run([sys.executable, '-IB', BASE/'build.py', config,
                                 '--map', renderer, '-o', target, '--project', '--check'],
                                capture_output=True, text=True)
        assert result.returncode==exit_code, (result.stderr, result.stdout)
        assert before==(tree(target) if target.exists() else None)
        if exit_code!=1:
            assert json.loads(result.stdout)['changed']==(exit_code==2)

    verify(2)
    assert not target.exists()
    assert publish(config,target=target)['links']==5
    verify(0)
    saved = frame(target)
    assert {(e['a'], e['b'], e['txt']) for e in saved['graph'] if e['rel']=='supports'}=={
        (edge['from'], 'check', edge['why']) for edge in inputs}
    report = next(n for n in saved['nodes'] if n['id']=='check')
    assert (report['state'],report['origin'],report['textKind'])==('done','reconstructed','summary')
    passed.extend(['explicit-evidence-after-export','check-missing-and-current'])
    page['links'] = inputs[:1]
    save(config, settings)
    verify(2)
    page['links'] = inputs
    save(config, settings)
    verify(0)
    passed.append('stale-on-lost-relation-with-unchanged-wiki')

    follow = dict(parent='index',links=[{'from':'check','rel':'follows','why':'Review the result.'}])
    settings['pages']['trial/review.md'] = follow
    (case/'wiki/review.md').write_text('---\ntype: report\n---\n# Review\n\nCheck first.\n')
    save(config, settings)
    verify(2)
    updated = publish(config, target=target)
    assert (updated['documents'],updated['links'],updated['changed'])==(5,7,True)
    assert all(edge in frame(target)['graph'] for edge in saved['graph'])
    assert not publish(config,target=target)['changed']
    verify(0)
    passed.append('stale-add-followup-repeat')
    for test, bad, reason in [
        ('missing-input', [{'from':'gone','rel':'supports','why':'A'}], 'invalid input'),
        ('self-input', [{'from':'check','rel':'supports','why':'A'}], 'invalid input'),
        ('duplicate-input', inputs*2, 'duplicate link'),
        ('reserved-relation', [dict(inputs[0],rel='section')], 'invalid relation'),
        ('missing-reason', [dict(inputs[0],why=' ')], 'nonempty line'),
        ('unknown-link-field', [dict(inputs[0],extra='yes')], 'invalid fields'),
        ('cyclic-links', [{'from':'review','rel':'supports','why':'A'}], 'cycle in page links'),
    ]:
        page['links'] = bad
        save(config, settings)
        denied(test,reason,config,target=target)
    verify(1)
    page['links'] = inputs
    save(config, settings)
    (target/'index.html').write_text('Manual changes')
    verify(1)
    passed.append('check-refuses-invalid-or-edited-output')

    # Records written on the page itself, without a descriptor.
    told, site = tmp/'told', tmp/'told-site'
    (told/'notes').mkdir(parents=True)
    old, new, claim = 'a'*64, 'b'*64, 'c'*64
    (told/'index.md').write_text('---\nokf_version: "0.3"\n---\n# Print shop\n\n* [Trial](notes/trial.md)\n'
                                 '* [Choice](<notes/choice.md>)\n')
    trial = '''---
type: report
x-id: trial
x-editor: Night shift
x-work-state: done
x-textkind: summary
x-record-sha256: %s
x-basis: %s
x-materials:
  - {kind: reply, label: Full report, ref: "chat:room-7/message-12"}
  - {kind: reply, label: Public copy, ref: "https://example.org/report"}
  - {kind: document, label: Measurements, ref: "https://example.org/data.csv"}
---
# Trial

See [the choice](<choice.md>), [its reasons](choice.md#why-now%%3F) and [a missing page](<gone.md>).
'''
    (told/'notes/trial.md').write_text(trial % (new, claim))
    choice = '''---
type: decision
x-id: choice
x-origin: reconstructed
x-work-state: me
x-evidence:
  - {target: notes/trial, role: answers, reason: The trial measured the interval.}
  - {target: notes/trial, role: input, reason: Read before choosing., edition: %s}
  - {target: notes/trial, role: input, reason: Read again., edition: %s}
x-uses:
  - {id: trial, edition: %s, basis: %s}
---
# Choice
'''
    page = told/'notes/choice.md'
    good = choice % (old, new, old, claim)
    page.write_text(good)
    result = publish(told, target=site)
    assert (result['documents'],result['links'],result['materials'],result['withheld'])==(3,3,2,1)
    data = frame(site)
    assert [(e['a'],e['b'],e['rel'],e['txt']) for e in data['graph']]==[
        ('index','trial','section','“Print shop” includes “Trial”.'),
        ('trial','choice','answers','The trial measured the interval.'),
        ('trial','choice','input','Read before choosing.')]
    first, second = (next(n for n in data['nodes'] if n['id']==k) for k in ('trial','choice'))
    assert (first['kind'],first['by'],first['state'],first['origin'],first['textKind'])==(
        'report','Night shift','done','recorded','summary')
    assert (second['kind'],second['by'],second['state'],second['origin'])==('decision','local','me','reconstructed')
    passed.append('recorded-links-states-and-authors')
    assert first['materials']==[dict(kind='link',label='Public copy',ref='https://example.org/report'),
                                dict(kind='document',label='Measurements',ref='https://example.org/data.csv')]
    assert first['sources'][-1]=='Originals without a public address: 1'
    assert all(b'room-7' not in content for content,_ in tree(site).values())
    passed.append('private-original-counted-not-exported')
    (told/'notes/trial.md').write_text(trial % (new, claim)+'\nSee `chat:room-7/message-12`.\n')
    publish(told, target=site)
    assert s.load(site/'report.json')['warnings'][0]=='addresses left out of x-materials remain in the text of pages: 1'
    (told/'notes/trial.md').write_text(trial % (new, claim))
    publish(told, target=site)
    passed.append('repeated-private-address')
    assert '[the choice](<#article/choice/>), [its reasons](#article/choice/?section=why-now%3F)' in first['body']
    assert '[a missing page](<gone.md>)' in first['body']
    assert s.load(site/'report.json')['warnings']==['unresolved relative link in local/notes/trial.md: gone.md']
    passed.append('links-open-articles-on-the-map')
    (told/'notes/trial.md').write_text(trial % (new, 'd'*64))
    publish(told, target=site)
    assert s.load(site/'report.json')['warnings'][0]=='input changed since use: trial -> choice'
    passed.append('changed-input')
    for test, before, after, reason in [
        ('missing-evidence','notes/trial, role: answers','notes/gone, role: answers','missing evidence'),
        ('self-evidence','notes/trial, role: answers','notes/choice, role: answers','missing evidence'),
        ('unknown-evidence-role','role: answers','role: section','unknown role'),
        ('evidence-without-reason','The trial measured the interval.','" "','nonempty line'),
        ('invalid-edition',old,'today','invalid edition'),
        ('missing-used-page','{id: trial','{id: gone','missing used page'),
        ('unknown-work-state','x-work-state: me','x-work-state: soon','unknown work state'),
    ]:
        page.write_text(good.replace(before, after))
        denied(test,reason,told,target=site)
    page.write_text(good)
    (told/'notes/trial.md').write_text((trial % (new, claim)).replace('x-editor:','''x-evidence:
  - {target: notes/choice, role: follows, reason: Printed after the choice.}
x-editor:'''))
    denied('cyclic-evidence','cycle in page links',told,target=site)

    # Topics hold dated events. An event keeps its section link only if nothing else in the topic leads to it.
    base, site = tmp/'dated', tmp/'dated-site'
    for name in ('topics','events'):
        (base/'wiki'/name).mkdir(parents=True)
    subjects = ['subject-%02d' % n for n in range(12)]
    (base/'wiki/index.md').write_text('---\nokf_version: "0.3"\n---\n# Shop\n\n'+
                                      ''.join('* [%s](topics/%s.md)\n' % (k,k) for k in subjects))
    (base/'wiki/log.md').write_text('# Log\n')
    def event(name, topic, *evidence):
        rows = ''.join('  - {target: events/%s, role: follows, reason: Next step.}\n' % e for e in evidence)
        (base/'wiki/events'/(name+'.md')).write_text(
            '---\ntype: report\nx-id: %s\nx-nsz-parent: %s\n%s---\n# %s\n' % (
                name, topic, 'x-evidence:\n'+rows if rows else '', name))
    for n, k in enumerate(subjects):
        (base/'wiki/topics'/(k+'.md')).write_text('---\ntype: synthesis\nx-id: %s\n---\n# %s\n' % (k,k))
        event('first-%02d' % n, k)
        event('other-%02d' % n, k, 'first-%02d' % n)
    event('elsewhere','subject-01','first-00')
    config = tmp/'dated.json'
    save(config,{'format':1,'sources':[{'name':'shop','local':'dated/wiki'}],
                 'views':{'main':{'groups':subjects}}})
    publish(config,target=site)
    sections = {(e['a'],e['b']) for e in frame(site)['graph'] if e['rel']=='section'}
    assert ('subject-00','first-00') in sections and ('subject-01','elsewhere') in sections
    assert ('subject-00','other-00') not in sections and len(sections)==25
    passed.append('section-link-only-where-needed')
    # The index lists the topics, so the reader never folds them.
    layout = s.load(site/'report.json')['layout']
    assert layout['open'] and layout['groupings']==1, layout
    # Without the contents: none, twelve alone, 66 pairs, twelve times all but one, all.
    chain = tmp/'chain.html'
    chain.write_text((site/'index.html').read_text().replace('"rel":"section"','"rel":"follows"'))
    layout = json.loads(build.run_node(BASE/'check-layout.mjs',renderer,chain))
    assert not layout['open'] and layout['groupings']==92, layout
    passed.append('more-than-ten-groups')
    (base/'wiki/events/other-05.md').unlink()
    denied('group-of-one','at least two pages: subject-05',config,target=site)
    # With auto, a topic folds as soon as it has two pages. A small topic and the goal page stay open.
    (base/'wiki/topics/start.md').write_text('---\ntype: goal\nx-id: start\n---\n# Goal\n')
    event('aim','start')
    event('aim-two','start')
    save(config,{'format':1,'sources':[{'name':'shop','local':'dated/wiki'}],'views':{'main':{'groups':'auto'}}})
    publish(config,target=site)
    view = next(v for v in frame(site)['views'] if v['groups'])
    assert [g['id'] for g in view['groups']]==[k for k in subjects if k!='subject-05'], view['groups']
    passed.append('topics-fold-on-their-own')
    # An area stands above its topics. It never folds and always links to them, even if they cite each other.
    # A topic that relies on its own event still holds it.
    (base/'wiki/topics/kitchen.md').write_text('---\ntype: synthesis\nx-id: kitchen\n---\n# Kitchen\n')
    relies = 'x-evidence:\n  - {target: events/first-02, role: supports, reason: Result.}\n'
    for k, extra in (('subject-02',relies),('subject-03','x-evidence:\n  - {target: topics/subject-02, role: follows, reason: Next.}\n')):
        (base/'wiki/topics'/(k+'.md')).write_text('---\ntype: synthesis\nx-id: %s\nx-nsz-parent: kitchen\n%s---\n# %s\n' % (k,extra,k))
    publish(config,target=site)
    view = next(v for v in frame(site)['views'] if v['groups'])
    assert {g['id'] for g in view['groups']}=={k for k in subjects if k!='subject-05'}, view['groups']
    sections = {(e['a'],e['b']) for e in frame(site)['graph'] if e['rel']=='section'}
    assert {('index','kitchen'),('kitchen','subject-02'),('kitchen','subject-03'),('index','subject-04')} <= sections
    assert ('index','subject-02') not in sections
    passed.append('an-area-holds-topics')
    passed += check_goals(tmp, publish, denied)
    return passed


def check_goals(tmp, publish, denied):
    """The owner's page names the goals. Checks place pages without editing them."""
    base, site, passed = tmp/'goals', tmp/'goals-site', []
    (base/'events').mkdir(parents=True)
    (base/'index.md').write_text('---\nokf_version: "0.3"\n---\n# Shop\n\n* [Goals](goals.md)\n')
    home = '''---
type: goal
x-goals:
  title: Anyone can print a spare part
  current:
    - {id: speed, label: Faster print, title: A part prints in an hour, done: Ten parts in a row, from: events/choice}
    - {id: price, label: Lower cost, title: A part costs less, done: Under two dollars, from: events/choice}
---
# Goals
'''
    (base/'goals.md').write_text(home)
    def event(name, day, kind='report'):
        (base/'events'/(name+'.md')).write_text(
            '---\ntype: %s\ngenerated: {by: shop, at: %s}\n---\n# %s\n' % (kind, day, name))
    for name, day in (('choice','2026-03-01T09:00:00Z'),('nozzle','2026-03-02T09:00:00Z'),('poster','2026-03-02T10:00:00Z')):
        event(name, day)
    before = tree(base)
    def check(name, through, body):
        (base/'events'/(name+'.md')).write_text(
            '---\ntype: report\ngenerated: {by: shop, at: 2026-03-09T09:00:00Z}\nx-course:\n  through: %s\n%s---\n# %s\n' % (through, body, name))
    publish(base, target=site)
    goals = frame(site)['goals']
    assert [(g['id'],g['state'],g['members']) for g in goals['current']]==[('speed','active',[]),('price','active',[])]
    assert 'check' not in goals and 'now' not in goals['current'][0]
    passed.append('goals-before-the-first-check')
    first = '''  goals:
    - {id: speed, state: active, now: The nozzle works, pages: [events/nozzle, events/poster.md]}
    - {id: price, state: me, now: Choose a supplier}
  marks: [{page: events/nozzle, kind: stuck, text: Clogged}, {page: events/poster, kind: stuck, text: Ink ran out}]
'''
    check('check-one','2026-03-02',first)
    event('later','2026-03-03T00:00:01+00:00')
    event('note','2026-03-04T09:00:00Z','topic')
    publish(base, target=site)
    goals = frame(site)['goals']
    assert goals['current'][0]['members']==['events-nozzle','events-poster'] and goals['outside']==[]
    assert goals['check']==dict(page='events-check-one',day='2026-03-02',since=1), goals['check']
    assert all(tree(base)[k]==v for k,v in before.items())
    passed.append('check-places-pages-and-counts-newer-events')
    # The latest check wins, wherever its file sorts.
    second = '''  goals:
    - {id: speed, state: done, now: Ten parts printed, pages: [events/later]}
    - {id: gone, state: pause, now: Dropped}
  outside: [events/poster]
  marks:
    - {page: events/later, kind: decision, text: Ten parts it is}
    - {page: events/nozzle, kind: turn, text: Changed the nozzle}
'''
    check('a-check-two','2026-03-05T08:00:00Z',second)
    publish(base, target=site)
    goals = frame(site)['goals']
    assert [(g['state'],g.get('now'),g['members']) for g in goals['current']]==[
        ('done','Ten parts printed',['events-nozzle','events-later']),('active',None,[])]
    assert goals['outside']==['events-poster'] and goals['check']['since']==0
    assert goals['marks']==[
        dict(page='events-nozzle',kind='turn',text='Changed the nozzle',day='2026-03-02'),
        dict(page='events-poster',kind='stuck',text='Ink ran out',day='2026-03-02'),
        dict(page='events-later',kind='decision',text='Ten parts it is',day='2026-03-03')], goals['marks']
    assert s.load(site/'report.json')['warnings']==[
        'goal not checked yet: price','the latest course check covers a goal that is no longer current: gone']
    passed.append('later-check-moves-a-page')
    for name, body, reason in (
        ('missing-goal-page', second.replace('events/later','events/none'), 'missing page in goals'),
        ('page-inside-and-outside', second.replace('[events/poster]','[events/later]'), 'serves a goal and none'),
        ('unknown-goal-state', second.replace('done','soon'), 'unknown goal state'),
        ('unknown-kind-of-mark', second.replace('kind: turn','kind: win'), 'unknown kind of mark'),
        ('page-marked-twice', second.replace('events/nozzle','events/later'), 'marked twice'),
        ('goal-without-result', second.replace('Ten parts printed','" "'), 'nonempty line')):
        check('a-check-two','2026-03-05T08:00:00Z',body)
        denied(name, reason, base, target=site)
    check('a-check-two','spring',second)
    denied('invalid-check-date','ISO date',base,target=site)
    check('a-check-two','2026-03-05T08:00:00Z',second)
    (base/'events/choice.md').write_text(home.replace('# Goals','# Choice'))
    publish(base, target=site)
    assert 'goals' not in frame(site)
    assert 'goals need one page with x-goals, found 2' in s.load(site/'report.json')['warnings']
    passed.append('competing-goal-pages-show-nothing')
    return passed


if __name__=='__main__':
    os.umask(0o077)
    if not __debug__:
        raise SystemExit('Do not use -O')
    ap=argparse.ArgumentParser()
    ap.add_argument('--map',type=Path,required=True)
    args=ap.parse_args()
    with tempfile.TemporaryDirectory(dir=BASE.parent,prefix='test-') as name:
        tmp=Path(name)
        tests=check_lab(tmp,args.map.resolve())
        info={'ok':len(tests),'tests':tests}
        print(json.dumps(info,ensure_ascii=False,indent=2))
