#!/usr/bin/env python3
"""Start a project base in OKF or check one before a commit. No network access.

  python3 -IB okf.py init FOLDER --title "Cafe" --goal "How can we shorten the lunch queue?" [--by NAME]
  python3 -IB okf.py check FOLDER [--json]
  python3 -IB okf.py labels FOLDER [--json]

The check reads the files as they are now. The Meat Map tab reads the last commit.
Labels prints the names on the cards as a tree and marks the ones to review.
Exit 0 means no findings, 2 means findings to fix, 1 means that the map cannot be built.
"""
import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent
# A card with others below it is read from afar, an article from close up. Both limits are about two lines.
TOPIC, ARTICLE = 28, 48
sys.path.insert(0, str(HERE/'shared/okf'))
try:
    import convert
    from projection import moment, parse
    from sources import Error, need
except ImportError as exc:
    sys.exit('Install PyYAML for this Python 3 first: '+str(exc))


def page(path, body, **meta):
    path.parent.mkdir(parents=True, exist_ok=True)
    # JSON is valid YAML. One value per line keeps a page easy to edit and to compare.
    head = ''.join(key.replace('_', '-')+': '+json.dumps(value, ensure_ascii=False)+'\n' for key, value in meta.items())
    path.write_text('---\n'+head+'---\n# '+meta['title']+'\n\n'+body+'\n', encoding='utf-8')


def init(folder, title, goal, by):
    need(not folder.exists() or folder.is_dir() and not any(folder.iterdir()), 'choose a new or empty folder')
    for text in (title, goal, by):
        need(text.strip() == text and text and '\n' not in text, 'write the title, the goal and the name on one line')
    now = datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    (folder/'wiki/events').mkdir(parents=True)
    (folder/'map.json').write_text(json.dumps({
        'format': 1, 'sources': [{'name': 'base', 'local': 'wiki'}], 'views': {'main': {'groups': 'auto'}},
    }, indent=2)+'\n')
    start = dict(type='goal', title=goal, x_id='start', x_editor=by, x_work_state='active',
                 generated={'by': by, 'at': now}, x_through=now)
    page(folder/'wiki/topics/start.md', title, **start)
    (folder/'wiki/index.md').write_text(
        '---\nokf_version: "0.3"\ntitle: '+json.dumps(title, ensure_ascii=False)+'\n---\n# '+title+
        '\n\n* ['+re.sub(r'([\[\]\\])', r'\\\1', goal)+'](topics/start.md)\n', encoding='utf-8')
    print('Created map.json, wiki/index.md, wiki/topics/start.md and wiki/events/')


def findings(sources):
    """Rules of the base that a valid map can still break."""
    found = []

    def when(value, path):
        try:
            return moment(value)
        except Error:
            found.append('write the time as 2026-03-01T08:00:00Z: '+path)

    for src in sources:
        pages, heads = {}, {}
        for path in src.docs:
            meta, _, body = parse(src.docs[path])
            if '@thread:' in body:
                found.append('move the BB address from the text to x-materials: '+path)
            heads[path] = meta
            if path.startswith('topics/'):
                pages[meta.get('x-id')] = path
        times = {}
        for path, meta in heads.items():
            if not path.startswith('events/'):
                continue
            if meta.get('x-nsz-parent') not in pages:
                found.append('event without a topic in x-nsz-parent: '+path)
            if not isinstance(meta.get('generated'), dict) or 'at' not in meta['generated']:
                found.append('event without a time in generated.at: '+path)
                continue
            times[path] = when(meta['generated']['at'], path)
            if times[path] is None:
                del times[path]
                continue
            if Path(path).name != f"{times[path]:%Y-%m-%d}-{meta.get('x-id')}.md":
                found.append('name the event DATE-<x-id>.md after generated.at: '+path)
        for key, path in pages.items():
            topic = heads[path]
            if 'x-through' not in topic:
                found.append('topic without x-through: '+path)
                continue
            through = when(topic['x-through'], path)
            # The goal page sums up the whole base and an area sums up its topics.
            inside, size = {key}, 0
            while size < len(inside):
                size = len(inside)
                inside |= {k for k, p in pages.items() if heads[p].get('x-nsz-parent') in inside}
            late = [q for q, at in times.items() if through and at > through
                    and (topic.get('type') == 'goal' or heads[q].get('x-nsz-parent') in inside)]
            if late:
                found.append(f'bring {path} up to date, then x-through. Newer events: {len(late)}, latest {max(late, key=times.get)}')
    return found


def named(cards):
    """Mark labels by form alone. Whether a path makes sense is for the reader to judge."""
    marks, seen = [], {}
    for card in cards:
        label, reasons = card['label'], []
        # The first card and the goal page hold the question behind the project.
        if card['role'] != 'goal' and len(card['path']) > 1:
            if re.search(r'[?!？！]', label):
                reasons.append('name the subject and move the question to the article')
            elif re.search(r'[.…。](\s|$)', label):
                reasons.append('use a noun phrase')
            limit = TOPIC if card['cards'] else ARTICLE
            if len(label) > limit:
                reasons.append(f'shorten from {len(label)} to {limit} characters')
            if label.casefold() in seen:
                reasons.append('tell it apart from '+seen[label.casefold()])
        seen.setdefault(label.casefold(), card['page'])
        if reasons:
            marks.append({'page': card['page'], 'label': label, 'review': reasons})
    return marks


def convert_pages(folder, work):
    """Build the map in a temporary folder. Return its report, its sources and its cards from the top down."""
    need((folder/'map.json').is_file(), 'expected map.json in '+str(folder))
    files = [p.relative_to(folder).as_posix() for p in sorted(folder.rglob('*'))
             if p.is_file() and not p.is_symlink() and not any(s.startswith('.') for s in p.relative_to(folder).parts)]
    seen, pages = [], {}
    read, linearize = convert.read_source, convert.projection.linearize
    convert.read_source = lambda *args: seen.append(read(*args)) or seen[-1]
    convert.projection.linearize = lambda items: pages.update(items) or linearize(items)
    (work/'files.json').write_text(json.dumps(files))
    info = convert.main(folder, work/'project', work/'files.json')
    cards = []

    def walk(parent, path):
        for key, item in pages.items():
            if item.parent == parent:
                cards.append(dict(page=item.path if len(seen) == 1 else item.src.name+'/'+item.path,
                                  role=item.role, label=item.short, title=item.title, path=path+[item.short],
                                  cards=sum(p.parent == key for p in pages.values())))
                walk(key, path+[item.short])
    walk(None, [])
    return info, seen, cards


def labels(folder, as_json):
    with tempfile.TemporaryDirectory(prefix='meatmap-labels-') as temp:
        _, _, cards = convert_pages(folder, Path(temp).resolve())
    marks = named(cards)
    if as_json:
        print(json.dumps({'cards': cards, 'review': marks}, ensure_ascii=False, indent=2))
        return 0
    for card in cards:
        print('  '*(len(card['path'])-1)+card['label']+' · '+card['page'])
    print()
    for mark in marks:
        print('Review · '+mark['page']+' · '+'; '.join(mark['review']))
    print(len(cards), 'cards ·', len(marks), 'to review. Read each path from the top. Only you can tell whether it makes sense.')
    return 0


def check(folder, as_json):
    with tempfile.TemporaryDirectory(prefix='meatmap-check-') as temp:
        work = Path(temp).resolve()
        info, seen, cards = convert_pages(folder, work)
        proc = subprocess.run(['node', str(HERE/'project.mjs'), 'check', str(work/'project'), '--json'],
                              capture_output=True, text=True, timeout=100)
        # Findings about recorded inputs are reported as warnings below.
        need(proc.returncode in (0, 2), 'Meat Map rejected the pages: '+proc.stderr.strip()[:500])
        view = (work/'project/views/main.md').read_text(encoding='utf-8')
    header = dict((m[1], json.loads(m[2])) for m in re.finditer(r'(?m)^(\w+): (.+)$', view.split('\n---\n')[0]))
    notes = []
    if 'goals' not in header:
        notes.append('No goals yet, so the map shows no goal button. Ask the owner, then record them with the meatmap-goals skill.')
    unclear = len(named(cards))
    if unclear:
        notes.append(f'{unclear} card names to review. See okf.py labels.')
    status = subprocess.run(['git', '-C', str(folder), 'status', '--porcelain', '--', '.'], capture_output=True, text=True)
    if status.returncode:
        notes.append('Not a Git repository yet. The tab needs a commit.')
    elif status.stdout.strip():
        notes.append(f'{len(status.stdout.splitlines())} uncommitted changes. The tab shows the last commit.')
    result = dict(pages=info['documents'], links=info['links'], topics=len(header.get('groups', [])),
                  goals=len(header.get('goals', {}).get('current', [])),
                  findings=findings(seen)+info['warnings'], notes=notes)
    if as_json:
        print(json.dumps(result, ensure_ascii=False, indent=2))
    else:
        print('Pages', result['pages'], '· links', result['links'], '· folded topics', result['topics'], '· goals', result['goals'])
        print('\n'.join(['Fix · '+x for x in result['findings']]+['Note · '+x for x in notes]) or 'No findings')
    return 2 if result['findings'] else 0


def main():
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False, formatter_class=argparse.RawDescriptionHelpFormatter)
    commands = parser.add_subparsers(dest='command', required=True)
    start = commands.add_parser('init', help='create a base in a new or empty folder')
    start.add_argument('folder', type=Path)
    start.add_argument('--title', required=True)
    start.add_argument('--goal', required=True)
    start.add_argument('--by', default='Coordinator')
    test = commands.add_parser('check', help='build the map in a temporary folder and report findings')
    test.add_argument('folder', type=Path)
    test.add_argument('--json', action='store_true')
    names = commands.add_parser('labels', help='print the names on the cards as a tree')
    names.add_argument('folder', type=Path)
    names.add_argument('--json', action='store_true')
    args = parser.parse_args()
    try:
        folder = args.folder.resolve()
        if args.command == 'init':
            return init(folder, args.title, args.goal, args.by)
        return (labels if args.command == 'labels' else check)(folder, args.json)
    except (Error, OSError, ValueError, TypeError, KeyError, AttributeError, RecursionError, subprocess.SubprocessError) as exc:
        print('Stopped: '+(str(exc) if isinstance(exc, (Error, OSError)) else type(exc).__name__+' '+str(exc)), file=sys.stderr)
        return 1


if __name__ == '__main__':
    os.umask(0o077)
    sys.exit(main())
