// One command line for the three helper scripts, as the tests need it. It also
// writes a standalone HTML file, which the plugin itself never does.
import { isDocumentProject } from '../skills/meatmap/scripts/adapters/project-files.mjs';
import { buildSnapshots, options } from '../skills/meatmap/scripts/cli/construct.mjs';
import { printGit } from '../skills/meatmap/scripts/cli/notes-cli.mjs';
import { render, saveHtml } from '../skills/meatmap/scripts/cli/present.mjs';

const [cmd, dir, ...rest] = process.argv.slice(2);
const scripts = {
  make: () => import('../skills/meatmap/scripts/make.mjs'),
  notes: () => import('../skills/meatmap/scripts/notes.mjs'),
  project: () => import('../skills/meatmap/scripts/project.mjs'),
};
const start = (script, args) => {
  process.argv.splice(2, Infinity, ...args);
  return scripts[script]();
};
try {
  if (cmd === 'render') {
    const [path, ...args] = rest;
    const names = ['--history', '--title', '--audit', '--git', '--watch', '--topics'];
    const flags = options(args, Object.fromEntries(names.map((name) => [name, true])));
    await buildSnapshots(dir, flags, (data) => {
      const { git } = data.frames.at(-1);
      if (git) printGit(git);
      console.log(path, '· snapshots', data.frames.length, '·', saveHtml(path, render(data)), 'bytes');
    });
  } else if (cmd === 'bb') await start('make', [dir, ...rest]);
  else {
    const notes = cmd === 'audit' || cmd === 'review' || (cmd === 'check' && !isDocumentProject(dir));
    await start(notes ? 'notes' : 'project', [cmd, dir, ...rest]);
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
