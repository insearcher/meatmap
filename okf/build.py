#!/usr/bin/env python3
"""Build a standalone HTML from open OKF sources. No Git working copy required."""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import shutil
import stat
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from sources import Error, digest, fields, github_input, load, need, read_source
from projection import project

REPORT = 'report.json'
FORMAT = 'okf-map-build/1'


def parse_input(value, root):
    if value.startswith('https://'):
        item = github_input(value)
        base = Path.cwd()
    else:
        path = Path(value)
        if path.is_file() and path.name != 'index.md':
            need(root is None, 'set root in the JSON descriptor')
            settings = load(path)
            fields(settings, 'format id title sources pages first section_reason parent_reason references views', 'descriptor')
            need(settings.get('format')==1 and isinstance(settings['sources'],list), 'expected format 1')
            return settings, path.resolve().parent, False
        if path.is_file():
            path = path.parent
            root = root or '.'
        need(path.is_dir(), 'expected an OKF directory, index.md, JSON descriptor or GitHub URL')
        item = {'name':'local', 'local':str(path)}
        base = Path.cwd()
    if root is not None:
        need('root' not in item, 'root selected twice')
        item['root'] = root
    return {'format':1, 'sources':[item]}, base, True


def run_node(*args):
    proc = subprocess.run(['node', *args], env={'PATH':os.environ['PATH'],'LC_ALL':'C.UTF-8'},
                          capture_output=True, timeout=100)
    if proc.returncode:
        reason = proc.stderr.decode(errors='replace').strip()[:500]
        raise Error('Meat Map rejected output: '+(reason or 'check failed'))
    return proc.stdout


def inventory(folder):
    files = {}
    for path in sorted(folder.rglob('*')):
        key = path.relative_to(folder).as_posix()
        need(not path.is_symlink() and (path.is_dir() or stat.S_ISREG(path.stat().st_mode)),
             'unexpected output object')
        if path.is_dir():
            need(key in ('project','project/docs','project/views'), 'unknown output directory')
        elif key != REPORT:
            files[key] = digest(path.read_bytes())
    return files


def existing(out):
    if not out.exists():
        return None
    marker = out/REPORT
    need(out.is_dir() and marker.is_file() and not marker.is_symlink(), 'use a new or previously built output folder')
    current = load(marker)
    need(current.get('format') == FORMAT and current['outputs'] == inventory(out),
         'output was modified, refusing to replace it')
    return current


def build(value, destination, renderer, export=False, snapshot=None, root=None, citation_policy=None, *, check_only=False):
    need(not destination.is_symlink(), 'invalid output path')
    out = destination.resolve()
    renderer = renderer.resolve()
    need(renderer.is_file(), 'give --map /path/to/map.mjs or set MEATMAP_CLI')
    need(out.parent.is_dir() and out != out.parent, 'output parent must exist')
    before = existing(out)
    spec, base, direct = parse_input(value,root)
    cached = load(snapshot) if snapshot else None
    need(snapshot is None or isinstance(cached,dict), 'invalid offline snapshot')
    rows=spec['sources']
    need(0 < len(rows) <= 32, 'expected 1..32 explicit sources')
    names=set()
    public=set()
    for row in rows:
        key=row['name']
        need(key not in names, 'duplicate source name')
        names.add(key)
        if 'github' in row:
            name=row['github'].lower()
            need(name not in public, 'duplicate repository, choose one edition')
            public.add(name)
    sources=[read_source(row,base,out,cached,len(rows)>1,direct) for row in rows]
    with tempfile.TemporaryDirectory(prefix='.okf-stage-',dir=out.parent) as temp:
        stage=Path(temp)/'result'
        folder=stage/'project'
        info=project(spec,sources,folder)
        run_node(renderer,'check',folder,'--json')
        policy = ['--citation-policy', str(citation_policy.absolute())] if citation_policy else []
        run_node(renderer,'render',folder,stage/'index.html',*policy)
        tested=json.loads(run_node(HERE/'check-layout.mjs',renderer,stage/'index.html'))
        need(tested['nodes']==info['documents'] and tested['edges']==info['links'], 'render changed the graph')
        if not export:
            shutil.rmtree(folder)
        info.update(format=FORMAT, layout=tested, sources=[
            dict(name=src.name, root=src.root or '.', files=len(src.files), documents=len(src.docs),
                 **({'github':src.repo,'commit':src.sha,'tree':src.tree} if src.repo else {}))
            for src in sources], outputs=inventory(stage))
        (stage/REPORT).write_text(json.dumps(info,ensure_ascii=False,indent=2,sort_keys=True)+'\n',encoding='utf-8')
        need(existing(out)==before,'concurrent change in output')
        changed=before!=info
        if changed and not check_only:
            backup=Path(temp)/'previous'
            if before is not None:
                out.rename(backup)
            try:
                stage.rename(out)
            except BaseException:
                if backup.exists():
                    backup.rename(out)
                raise
        return dict(changed=changed, sources=len(sources), documents=info['documents'],links=info['links'],
                    files=sum(len(s.files) for s in sources), materials=info['materials'], withheld=info['withheld'],
                    views=tested['views'], paths=info['paths'], warnings=len(info['warnings']), html_sha256=info['outputs']['index.html'])


def main():
    parser = argparse.ArgumentParser(description=__doc__,allow_abbrev=False)
    parser.add_argument('input',help='local OKF directory, index.md, descriptor.json or GitHub URL')
    parser.add_argument('-o','--out',type=Path,required=True,help='new or managed output directory')
    parser.add_argument('--map',type=Path,default=Path(os.environ.get('MEATMAP_CLI','map.mjs')))
    parser.add_argument('--root',help='select repository-relative OKF folder if ambiguous')
    parser.add_argument('--snapshot',type=Path,help='offline snapshot JSON, no HTTP fallback')
    parser.add_argument('--project',action='store_true',help='also keep the meatmap/1 input folder')
    parser.add_argument('--check',action='store_true',
                        help='compare a fresh build without replacing output (exit 2 if missing or stale)')
    parser.add_argument('--citation-policy',type=Path,help='trusted, local list of exact Git citations to check')
    args=parser.parse_args()
    try:
        result=build(args.input,args.out,args.map,args.project,args.snapshot,args.root,args.citation_policy,
                     check_only=args.check)
        print(json.dumps(result,ensure_ascii=False))
        return 2 if args.check and result['changed'] else 0
    except (Error, OSError, ValueError, TypeError, KeyError, AttributeError, RecursionError, subprocess.SubprocessError) as exc:
        message=str(exc) if isinstance(exc,Error) else 'invalid input or operation failed ('+type(exc).__name__+')'
        print('Build stopped: '+message,file=sys.stderr)
        return 1


if __name__ == '__main__':
    os.umask(0o077)
    sys.exit(main())
