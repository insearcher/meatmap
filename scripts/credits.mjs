// Collect the runtime tree from the local Bun lock. Retain the verbatim license text.
import { readFileSync as read, existsSync } from 'node:fs';
import { join } from 'node:path';

export function credits(root = '.') {
  const lock = JSON.parse(read(join(root, 'bun.lock'), 'utf8').replace(/,(\s*[}\]])/g, '$1'));
  const entries = [];
  for (const p of Object.keys(lock.packages).sort()) {
    if (p.startsWith('@types/')) continue;
    if (!/^(@[\w-]+\/)?[\w-]+$/.test(p)) throw Error('unexpected lock entry ' + p);
    const dir = join(root, 'node_modules', p);
    const { name, version } = JSON.parse(read(join(dir, 'package.json'), 'utf8'));
    if (lock.packages[p][0] !== name + '@' + version) throw Error('package mismatch ' + p);
    const file = ['LICENSE', 'LICENSE.md', 'LICENSE.txt'].map((f) => join(dir, f)).find((f) => existsSync(f));
    if (!file) throw Error('missing license ' + p);
    entries.push(name + ' ' + version + '\n\n' + read(file, 'utf8').trimEnd());
  }
  const uiLicense = read(join(root, 'licenses', 'shared-ui.txt'), 'utf8');
  entries.push('BB shared UI\n\n' + uiLicense.trimEnd());
  return entries.join('\n\n-----------------\n\n') + '\n';
}
