import { readSync } from 'node:fs';
import { isatty } from 'node:tty';
import { initProject } from './edit.mjs';
import { projectFiles } from '../adapters/project-files.mjs';
import { parseProject, pin, resolve } from '../shared/core/documents.mjs';
import { fields, text } from '../shared/core/fields.mjs';
import { MAX_NOTE } from '../adapters/notes.mjs';
import { documentData } from '../shared/core/document-data.mjs';
import { messageRef } from '../shared/core/materials.mjs';
import { projectManifest, sourceManifest } from './project-manifest.mjs';
import { proposeQuestions } from '../engine/questions.mjs';
import { gitCoverage } from '../adapters/git-coverage.mjs';
import { options } from './construct.mjs';
import { printGit } from './notes-cli.mjs';

export const projectUsage = [
  'init FOLDER --id project-id --title "Project" [--goal "Question"] [--message BB_REF]',
  'trace FOLDER --message BB_REF [--json]',
  'questions FOLDER [--around ID] [--limit 1..32] [--wording] [--json]',
  'check FOLDER [--json] [--git PROJECTS.json]',
  'reports FOLDER [--json]',
  'reports FOLDER --compare ID [--json] < ORIGINAL.md',
  'manifest FOLDER [--expect DIGEST] [--commit FULL_SHA] [--json]',
  'pin FOLDER ID',
  'lookup FOLDER PROJECT/ID@EDITION',
];

// Only the caller supplies the permitted original. Never resolve a path, URL
// or message from a map. Limit stdin before decoding or looking for a match.
function readInput(wording = false) {
  if (isatty(0)) throw Error(wording ? 'Pipe the question labels to stdin' : 'Pipe the original Markdown to stdin');
  const bytes = Buffer.alloc(MAX_NOTE + 1);
  let size = 0;
  while (size < bytes.length) {
    const n = readSync(0, bytes, size, bytes.length - size);
    if (!n) break;
    size += n;
  }
  if (size > MAX_NOTE) throw Error(wording ? 'Question labels exceed 512 KiB' : 'Original exceeds 512 KiB');
  const source = new TextDecoder('utf-8', { fatal: true })
    .decode(bytes.subarray(0, size))
    .replace(/\r\n?/g, '\n')
    .replace(/\n$/, '');
  if (wording) {
    try {
      return JSON.parse(source);
    } catch {
      throw Error('Expected JSON question labels');
    }
  }
  if (!text(source) || /^# [^\n]+$/.test(source.trim()))
    throw Error('Expected original Markdown with content on stdin');
  return source;
}

function reports(model, flags) {
  if (flags['--compare']) {
    // A report may give access to a complete manual held in a topic.
    const doc = model.by.get(flags['--compare']);
    if (!doc) throw Error('Unknown document');
    const source = readInput();
    const matches = !!doc.note && ('\n' + doc.body + '\n').includes('\n' + source + '\n');
    const { id, revision } = doc;
    if (flags['--json']) console.log(JSON.stringify({ id, revision, matches }));
    else console.log(id, '·', matches ? 'Source text found intact' : 'Source text missing or changed');
    process.exitCode = matches ? 0 : 2;
    return;
  }

  const counts = { original: 0, summary: 0, referenceOnly: 0, unclassified: 0 };
  const rows = [];
  for (const doc of model.by.values()) {
    if (doc.role !== 'report') continue;
    const kind = doc.textKind ?? (doc.note ? 'unclassified' : 'referenceOnly');
    counts[kind]++;
    rows.push({ id: doc.id, revision: doc.revision, kind, materials: doc.materials?.length ?? 0 });
  }
  if (flags['--json']) console.log(JSON.stringify({ counts, reports: rows }, null, 2));
  else {
    console.log(
      'Report declarations ·', rows.length, 'reports ·', counts.original, 'original ·',
      counts.summary, 'summary ·', counts.referenceOnly, 'reference only ·', counts.unclassified, 'unclassified',
    );
    for (const row of rows) console.log(row.id, '·', row.kind, '·', row.materials, 'materials');
  }
}

function questions(dir, flags) {
  const limit = flags['--limit'] ?? '8';
  if (!/^([1-9]|[12][0-9]|3[0-2])$/.test(limit)) throw Error('Expected 1 to 32 questions');
  const files = projectFiles(dir);
  const { digest } = sourceManifest(files);
  const model = parseProject(files);
  const { nodes, graph } = documentData(model);
  let labels = [];
  if (flags['--wording']) {
    const input = readInput(true);
    fields(input, ['digest', 'labels']);
    if (input.digest !== digest) throw Error('Project changed. Review questions against the current edition.');
    if (!Array.isArray(input.labels)) throw Error('Expected question labels');
    labels = input.labels;
  }
  const preview = proposeQuestions({ articles: nodes, links: graph, around: flags['--around'], limit: Number(limit), labels });
  // Return enough context to audit an answer without copying article bodies,
  // private message references or attachment paths into a generated prompt.
  const evidence = preview.evidence.map(({ edges, ...item }) => ({
    ...item, links: edges.map(i => {
      const { a, b, rel } = graph[i];
      return { from: a, to: b, rel };
    }),
  }));
  if (flags['--json']) {
    console.log(JSON.stringify({ project: model.key, digest, ...preview, evidence }, null, 2));
    return;
  }
  console.log('Question preview ·', model.key, '·', digest);
  for (const [i, path] of preview.paths.entries()) {
    console.log(path.id, '·', path.title, '·', evidence[i].method);
    console.log('  Articles ·', path.members.join(', '));
  }
  if (preview.remaining) console.log('Other candidates ·', preview.remaining);
  for (const item of preview.review) console.log('Review ·', item.id, '·', item.reason);
}

export function runProject(cmd, dir, args) {
  if (!dir || dir.startsWith('--')) throw Error(projectUsage.join('\n'));
  if (cmd === 'questions')
    return questions(dir, options(args, { '--around': true, '--limit': true, '--wording': false, '--json': false }));
  if (cmd === 'init') {
    const f = options(args, { '--title': true, '--id': true, '--goal': true, '--message': true });
    initProject(dir, f['--id'], f['--title'], f['--goal'], f['--message']);
    console.log('Created project.md and docs/start.md');
    return;
  }
  if (cmd === 'trace') {
    const f = options(args, { '--message': true, '--json': false });
    const ref = f['--message'];
    if (!ref || !messageRef.test(ref)) throw Error('Use --message with an exact BB message reference');
    // A single message can cover several independent assignments. Return only
    // explicit citations and adjacent links, never a guessed causal history.
    const model = parseProject(projectFiles(dir));
    const { nodes, graph } = documentData(model);
    const matches = nodes.filter(n => n.sources.includes(ref))
      .map(({ id, no, kind, state, revision }) => ({ id, no, kind, state, revision }));
    const ids = new Set(matches.map(n => n.id));
    const links = graph.filter(e => ids.has(e.a) || ids.has(e.b))
      .map(({ a, b, rel, edition }) => ({ from: a, to: b, rel, edition }));
    if (f['--json']) console.log(JSON.stringify({ project: model.key, matches, links }, null, 2));
    else {
      console.log('Current documents citing this message:', matches.length);
      for (const n of matches) console.log(n.no, n.id, n.kind, n.state, n.revision);
      for (const e of links) console.log(e.from, '->', e.to, e.rel, e.edition ?? '');
    }
    process.exitCode = matches.length ? 0 : 2;
    return;
  }
  if (cmd === 'manifest') {
    const f = options(args, { '--expect': true, '--commit': true, '--json': false });
    const report = projectManifest(dir, f['--expect'], f['--commit']);
    if (f['--json']) console.log(JSON.stringify(report, null, 2));
    else {
      console.log(report.project, '·', report.files.length, 'files · SHA-256', report.digest);
      if (report.matches === false) console.log('The expected digest differs.');
      if (report.committed === false) console.log('The dedicated repository does not match the requested commit.');
      if (report.committed) console.log('Verified local commit', report.commit);
    }
    process.exitCode = report.matches === false || report.committed === false ? 2 : 0;
    return;
  }
  if (cmd === 'reports') {
    const flags = options(args, { '--compare': true, '--json': false });
    return reports(parseProject(projectFiles(dir)), flags);
  }
  if (cmd === 'check') {
    const f = options(args, { '--git': true, '--json': false });
    const model = parseProject(projectFiles(dir));
    const frame = documentData(model);
    const nodes = frame.nodes.map(({ id, title, kind, by, state, freshness, revision }) => ({
      id,
      title,
      role: kind,
      by,
      state,
      freshness,
      revision,
    }));
    const queue = nodes.filter((n) => n.freshness !== 'current');
    const git = f['--git'] ? gitCoverage(f['--git'], nodes) : undefined;
    const pending =
      !!queue.length ||
      !!git?.repositories.some((r) => !r.complete || !r.worktree || r.commits.some((c) => !c.nodes.length));
    const data = { id: model.key, title: model.title, nodes, queue, git, pending };
    if (f['--json']) console.log(JSON.stringify(data, null, 2));
    else {
      console.log('Documents ·', nodes.length, 'Links ·', frame.graph.length, 'Needs review ·', queue.length);
      for (const row of queue) console.log(row.id, '·', row.freshness, '·', row.title);
      if (git) printGit(git);
    }
    process.exitCode = pending ? 2 : 0;
    return;
  }
  if (args.length !== 1 || !['pin', 'lookup'].includes(cmd)) throw Error(projectUsage.join('\n'));
  const model = parseProject(projectFiles(dir));
  if (cmd === 'pin') {
    const doc = model.by.get(args[0]);
    if (!doc || model.status.get(doc.id) !== 'current') throw Error('unknown document or unresolved input');
    console.log(JSON.stringify(pin(doc)));
  } else {
    const { doc, current } = resolve(model, args[0]);
    if (!current) console.error('Historical edition. Read the current document before acting.');
    process.stdout.write(doc.md);
  }
}
