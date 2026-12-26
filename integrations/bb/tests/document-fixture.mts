import type { TestContext } from 'node:test';
import { mkdirSync, mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { initProject } from '../skills/meatmap/scripts/cli/edit.mjs';
import { construct } from '../skills/meatmap/scripts/cli/construct.mjs';
import { render } from '../skills/meatmap/scripts/cli/present.mjs';
import { writeBB } from '../skills/meatmap/scripts/cli/bb.mjs';
import { pack } from '../skills/meatmap/scripts/shared/core/documents.mjs';

export function lazyFixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'mm-sdk-index-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, 'test');
  initProject(dir, 'sample', 'Sample', 'The original question.');
  const report = (word: string) =>
    writeFileSync(
      join(dir, 'docs/answer.md'),
      pack(
        {
          id: 'answer',
          role: 'report',
          by: 'Team',
          links: [{ from: 'start', rel: 'answers', why: 'Test the question.' }],
        },
        '# Answer\n\n' + word + ' answer.\n\n## Scope\n\nLimited coverage.',
      ),
    );
  report('Previous');
  const first = construct(dir, {}).frames[0];
  first.sha = '1'.repeat(40);
  report('Current');
  const current = construct(dir, {});
  const model = { ...current, frames: [first, current.frames[0]], start: 1 };
  const save = (data = model) => writeBB(data, 'test', root, { lazy: true });
  const { file } = save();
  const input = { file, threadId: 'thr_example' };
  const snapshot = readFileSync(join(root, file), 'utf8');
  const index = JSON.parse(snapshot);
  const key = (frame = 1, id = 'answer') => {
    const { revision, article } = index.frames[frame].nodes.find((n) => n.id === id);
    return { project: 'sample', frame, id, revision, article };
  };
  return { root, save, model, current, index, input, snapshot, key };
}

export function documentPage(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'mm-sdk-docs-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  initProject(root, 'sample', 'Sample', 'The original question.');
  return render(construct(root, {}));
}

// Two articles inside a topic, with addresses the text can open and cannot.
export function topicFixture(t: TestContext, siblings: string[] = [], after?: string) {
  const root = mkdtempSync(join(tmpdir(), 'mm-sdk-topics-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, 'test');
  initProject(dir, 'sample', 'Sample', 'Read [the plan](#article/plan/) or [the removed note](#article/gone/).');
  const put = (id: string, role: string, title: string, body: string) => writeFileSync(join(dir, 'docs', id + '.md'),
    pack({ id, role, by: 'Team', links: [{ from: id === 'work' ? 'start' : 'work', rel: 'section', why: 'Part of the work.' }] },
      '# ' + title + '\n\n' + body));
  put('work', 'synthesis', 'Work', 'Two steps.');
  put('plan', 'report', 'Plan', 'See [the scope](#article/result/?section=scope).');
  put('result', 'report', 'Result', 'Done.\n\n## Costs\n\nLow.\n\n## Scope\n\nLunch.');
  for (const id of siblings) writeFileSync(join(dir, 'docs', id + '.md'), pack({ id, role: 'report', by: 'Team',
    links: [{ from: 'start', rel: 'section', why: 'Another topic.' }, ...after ? [{ from: after, rel: 'follows', why: 'The next step.' }] : []] }, '# ' + id + '\n\nText.'));
  mkdirSync(join(dir, 'views'), { recursive: true });
  writeFileSync(join(dir, 'views/main.md'), pack({ id: 'main', initial: 'start', order: ['start', 'work', 'plan', 'result', ...siblings], groups: [{ id: 'work', members: ['plan', 'result'] }] }, '# Sample'));
  const model = construct(dir, {});
  const { file } = writeBB(model, 'test', root, { lazy: true });
  return { model, snapshot: readFileSync(join(root, file), 'utf8'), html: render(model) };
}
