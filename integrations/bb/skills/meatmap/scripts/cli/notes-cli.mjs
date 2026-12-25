// Both the standalone CLI and the BB skill use the same local review rules.
// This entry point has no BB client, permissions or publication commands.
import { readFileSync } from 'node:fs';
import { options } from './construct.mjs';
import { audit, printAudit } from '../core/audit.mjs';
import { gitCoverage } from '../adapters/git-coverage.mjs';
import { review } from './edit.mjs';
import { readDirectory } from '../adapters/notes.mjs';
import { isDocumentProject } from '../adapters/project-files.mjs';

export const noteUsage = [
  'check FOLDER [--git PROJECTS.json] [--json]',
  'audit FOLDER [--json] < INPUTS.txt',
  'review FOLDER NODE --expect TICKET [--evidence REPLY_ADDRESS]',
];

export function printGit(report) {
  for (const repo of report.repositories) {
    const missing = repo.commits.filter((commit) => !commit.nodes.length);
    const label = repo.head ? repo.head.slice(0, 12) : 'HEAD unknown';
    console.log('Git ·', repo.name, '·', label, '·', report.checkedAt);
    if (!repo.complete) console.log('  Partial check ·', repo.reason);
    console.log('  Commits checked ·', repo.commits.length, '· unlinked ·', missing.length);
    for (const commit of missing) console.log('  Unlinked ·', commit.sha);
    const w = repo.worktree;
    if (w)
      console.log('  Staged ·', w.staged, '· unstaged ·', w.unstaged, '· new files ·', w.untracked);
    else console.log('  Working tree status unknown');
  }
}

export function runNotes(cmd, dir, args, help) {
  if (!dir || dir.startsWith('--')) throw Error(help);
  if (isDocumentProject(dir)) throw Error('Document project. Use project.mjs check instead of the flat notes helper.');
  if (cmd === 'audit') {
    const opt = options(args, { '--json': false });
    if (process.stdin.isTTY) throw Error('pass a list of message IDs on stdin');
    const { graph } = readDirectory(dir);
    const result = audit(graph, readFileSync(0, 'utf8'));
    console.log(opt['--json'] ? JSON.stringify(result, null, 2) : printAudit(result));
    process.exitCode = result.pending ? 2 : 0;
    return;
  }
  if (cmd === 'check') {
    const opt = options(args, { '--json': false, '--git': true });
    const { graph: g } = readDirectory(dir);
    if (opt['--git']) {
      g.git = gitCoverage(opt['--git'], g.nodes);
      g.pending ||= g.git.repositories.some(
        (repo) => !repo.complete || !repo.worktree || repo.commits.some((c) => !c.nodes.length),
      );
    }
    if (opt['--json']) console.log(JSON.stringify(g, null, 2));
    else {
      console.log(
        'Nodes',
        g.nodes.length,
        '· links',
        g.edges.length,
        '· review',
        g.queue.length,
        '· blocked',
        g.blocked.length,
      );
      for (const q of g.queue)
        console.log(
          '  ' + q.id,
          '·',
          q.reviewer === 'person' ? 'human decision' : 'agent review',
          '·',
          q.changes.map((c) => c.target + ' (' + c.condition + ')').join(', '),
          '· --expect',
          q.ticket,
        );
      if (g.waiting.length) console.log('Waiting for a person ·', g.waiting.join(', '));
      if (g.missing.length) console.log('Missing input for ·', g.missing.join(', '));
      for (const { node, target } of g.missingRefs) console.log('Broken link ·', node, '→', target);
      for (const gap of g.gaps) console.log('Check ·', gap.key, gap.id || '', gap.title, '·', gap.issue);
      if (g.git) printGit(g.git);
    }
    process.exitCode = g.pending ? 2 : 0;
    return;
  }
  if (cmd === 'review') {
    const id = args.shift();
    const flags = options(args, { '--expect': true, '--evidence': true });
    if (!id || !flags['--expect']) throw Error(help);
    console.log('Updated ·', review(dir, id, flags['--expect'], flags['--evidence']));
    return;
  }
  throw Error(help);
}
