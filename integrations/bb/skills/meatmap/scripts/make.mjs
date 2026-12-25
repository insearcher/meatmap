#!/usr/bin/env node
import { buildSnapshots, options } from './cli/construct.mjs';
import { writeBB } from './cli/bb.mjs';
import { printGit } from './cli/notes-cli.mjs';

function save(data, flags) {
  const out = writeBB(data, flags['--name'], undefined, { lazy: flags['--lazy'] });
  const curr = data.frames.at(-1);
  if (data.version === 3) {
    console.log(
      out.file,
      '·',
      curr.nodes.length,
      'documents ·',
      curr.graph.length,
      'links ·',
      out.bytes,
      'bytes',
    );
    if (curr.nodes.some((n) => n.freshness !== 'current'))
      console.warn('Review the inputs to these documents.');
    if (curr.git) printGit(curr.git);
    console.log(
      'bb meatmap show' +
        (flags['--name'] ? ' --name ' + flags['--name'] : '') +
        (flags['--lazy'] ? ' --lazy' : ''),
    );
    return;
  }
  const gaps = curr.prompts.filter((p) => p.issue).length;
  const stale = curr.nodes.filter((n) => n.freshness !== 'current').length;
  console.log(out.file, '·', curr.nodes.length, 'nodes ·', curr.edges.length, 'links ·', out.bytes, 'bytes');
  if (gaps || curr.audit?.pending) console.warn('Some incoming requests are missing. Check the map.');
  if (stale || curr.missingRefs.length) console.warn('Check node links and revisions.');
  if (curr.git) printGit(curr.git);
  console.log('bb meatmap show' + (flags['--name'] ? ' --name ' + flags['--name'] : ''));
}

try {
  const [dir, ...args] = process.argv.slice(2);
  if (!dir || dir.startsWith('-'))
    throw Error(
      'node make.mjs NOTES [--name SLUG] [--lazy] [--title TITLE] [--audit FILE] [--topics FILE] [--history 1..30] [--git FILE] [--watch SECONDS]',
    );
  const flags = options(args, {
    '--name': true,
    '--lazy': false,
    '--title': true,
    '--audit': true,
    '--git': true,
    '--topics': true,
    '--history': true,
    '--watch': true,
  });
  await buildSnapshots(dir, flags, (data) => save(data, flags));
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
