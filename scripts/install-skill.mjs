import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const name = 'meatmap-offline';
const clients = new Map([['codex', '.agents'], ['claude', '.claude'], ['bb', '.bb']]);
const usage = 'Usage: node scripts/install-skill.mjs <codex|claude|bb> [--apply]';

// Include offline examples so the installed guide can be followed without
// the checkout. Never discover inputs by walking a working directory.
const runtime = [
  'LICENSE', 'NOTICE.md', 'THIRD_PARTY_NOTICES.txt', 'package.json', 'viewer.html', 'map.mjs',
  'adapters/document-view.mjs', 'adapters/project-files.mjs', 'cli/html.mjs', 'cli/citations.mjs',
  'src/branches.js', 'src/orientation.js',
  'core/card-data.mjs', 'core/direction.mjs', 'core/document-data.mjs', 'core/documents.mjs',
  'core/fields.mjs', 'core/goals.mjs', 'core/materials.mjs', 'core/model.mjs', 'core/overview.mjs',
  'core/projection.mjs', 'core/reading-paths.mjs',
  'okf/build.py', 'okf/sources.py', 'okf/projection.py', 'okf/check-layout.mjs',
  'okf/README.md', 'docs/agent-guide.md', 'docs/install-skill.md',
  'example/project.md', 'example/views/main.md', 'example/docs/question.md', 'example/docs/demand.md',
  'example/docs/cost.md', 'example/docs/estimate.md', 'example/docs/trial.md',
  'okf/examples/workshop/wiki/index.md', 'okf/examples/workshop/wiki/queue.md',
  'okf/examples/workshop/wiki/check.md', 'okf/examples/workshop/wiki/filament.md',
  'okf/examples/multiple/sources.json', 'okf/examples/multiple/snapshot.json',
];

function install([client, flag, ...rest]) {
  if (!clients.has(client) || (flag !== undefined && flag !== '--apply') || rest.length) throw Error(usage);
  if (Number(process.versions.node.split('.')[0]) < 22) throw Error('Use Node.js 22 or later.');
  const home = homedir();
  if (!home || resolve(home) !== home) throw Error('Cannot determine an absolute home directory.');
  const dirs = [clients.get(client), 'skills', name];
  const target = join(home, ...dirs);
  const files = new Map();
  function include(source, output) {
    const path = join(root, source);
    if (!lstatSync(path).isFile() || relative(realpathSync(root), realpathSync(path)) !== join(source))
      throw Error('Expected a regular release file: ' + source);
    files.set(output, readFileSync(path));
  }
  for (const f of ['SKILL.md', 'agents/openai.yaml']) include('skills/' + name + '/' + f, f);
  for (const f of runtime) include(f, 'runtime/' + f);

  let path = home;
  for (const segment of dirs) {
    path = join(path, segment);
    const st = lstatSync(path, { throwIfNoEntry: false });
    if (st && !st.isDirectory()) throw Error('Expected a directory without a symlink: ' + path);
  }
  const plan = { client, target, files: files.size };
  if (existsSync(target)) {
    const entries = readdirSync(target, { recursive: true, withFileTypes: true });
    const exact = entries.every(e => {
      if (e.isDirectory()) return true;
      const path = join(e.parentPath, e.name);
      const data = files.get(relative(target, path).replaceAll('\\', '/'));
      return e.isFile() && data && readFileSync(path).equals(data);
    });
    if (!exact || entries.filter(e => e.isFile()).length !== files.size)
      throw Error('Existing skill differs. Left it unchanged: ' + target);
    return { ...plan, status: 'unchanged' };
  }
  if (!flag) return { ...plan, status: 'preview' };
  mkdirSync(dirname(target), { recursive: true, mode: 0o700 });
  mkdirSync(target, { mode: 0o700 });
  // Write the discovery entry last. A partial write cannot activate a skill.
  for (const [file, contents] of [...files].reverse()) {
    const path = join(target, file);
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    writeFileSync(path, contents, { flag: 'wx', mode: 0o600 });
  }
  return { ...plan, status: 'installed' };
}

try {
  console.log(JSON.stringify(install(process.argv.slice(2))));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
