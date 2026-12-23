import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';

const root = fileURLToPath(new URL('../', import.meta.url));
const installer = join(root, 'scripts', 'install-skill.mjs');
function isolated(t) {
  const home = mkdtempSync(join(tmpdir(), 'map skill '));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const run = (...args) => spawnSync(process.execPath, args, {
    cwd: home, encoding: 'utf8', env: { ...process.env, HOME: home, USERPROFILE: home },
  });
  return { home, run };
}

for (const [client, base] of [['codex', '.agents'], ['claude', '.claude'], ['bb', '.bb']]) {
  test(client + ' preview is read-only and the installed skill renders without the checkout', t => {
    const { home, run } = isolated(t);
    const target = join(home, base, 'skills', 'meatmap-offline');
    const install = (...args) => {
      const r = run(installer, client, ...args);
      assert.equal(r.status, 0, r.stderr);
      const plan = JSON.parse(r.stdout);
      assert.equal(plan.target, target);
      return plan.status;
    };
    assert.equal(install(), 'preview');
    assert.equal(existsSync(dirname(target)), false);
    assert.equal(install('--apply'), 'installed');
    const entry = join(target, 'SKILL.md');
    assert.match(readFileSync(entry, 'utf8'), /^---\nname: meatmap-offline\n/);
    const runtime = join(target, 'runtime');
    const cli = join(runtime, 'map.mjs');
    assert.equal(existsSync(join(runtime, 'okf', 'build.py')), true);
    assert.equal(existsSync(join(runtime, 'okf', 'history.py')), false);
    assert.equal(existsSync(join(runtime, 'okf/examples/workshop/wiki/index.md')), true);
    assert.equal(existsSync(join(runtime, 'okf/examples/multiple/snapshot.json')), true);
    const r = run(cli, 'render', join(runtime, 'example'), 'output.html');
    assert.equal(r.status, 0, r.stderr);
    assert.ok(readFileSync(join(home,'output.html')).equals(readFileSync(join(root, 'viewer.html'))));
    assert.equal(install('--apply'), 'unchanged');
    writeFileSync(entry, 'Keep my changes');
    assert.notEqual(run(installer, client, '--apply').status, 0);
    assert.equal(readFileSync(entry, 'utf8'), 'Keep my changes');
  });
}

test('installer rejects unknown destinations and linked client directories', t => {
  const { home, run } = isolated(t);
  for (const args of [['other'], ['bb', '--force'], ['claude','--apply','extra']])
    assert.notEqual(run(installer, ...args).status, 0);
  symlinkSync(home, join(home, '.agents'), 'junction');
  assert.notEqual(run(installer, 'codex', '--apply').status, 0);
  assert.equal(existsSync(join(home, 'skills')), false);
});
