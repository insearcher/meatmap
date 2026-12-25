// A fictional market shoot in five revisions of flat notes. Every run builds it
// again in a disposable repository, so the notes cite real revisions.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { review } from '../skills/meatmap/scripts/cli/edit.mjs';
import { readDirectory, series } from '../skills/meatmap/scripts/adapters/notes.mjs';
import { project } from '../skills/meatmap/scripts/cli/present.mjs';

export function replay(unchanged = false) {
  const home = mkdtempSync(join(tmpdir(), 'mm-market-')),
    folder = join(home, 'notes');
  const env = {
    PATH: process.env.PATH,
    HOME: home,
    LC_ALL: 'C',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_AUTHOR_NAME: 'Example',
    GIT_AUTHOR_EMAIL: 'example@example.invalid',
    GIT_COMMITTER_NAME: 'Example',
    GIT_COMMITTER_EMAIL: 'example@example.invalid',
    GIT_TERMINAL_PROMPT: '0',
  };
  const git = (...args) =>
    execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgSign=false', ...args], {
      cwd: home,
      env,
      stdio: 'pipe',
    });
  const write = (id, lines) =>
    writeFileSync(join(folder, id + '.md'), lines.join('\n') + '\n', { mode: 0o600 });
  const field = (id) => readDirectory(folder).graph.nodes.find((n) => n.id === id);
  const pin = (id) => id + '@' + field(id).revision;
  const confirm = (id, evidence) => review(folder, id, field(id).ticket, evidence);
  const save = (i) => {
    env.GIT_COMMITTER_DATE = env.GIT_AUTHOR_DATE = '2026-03-10T10:0' + i + ':00Z';
    git('add', '--', 'notes');
    git('commit', '-qm', 'Step ' + (i + 1));
  };
  const change = (id, changes) => {
    const dest = join(folder, id + '.md');
    let body = readFileSync(dest, 'utf8');
    for (const [a, b] of changes) {
      if (!body.includes(a)) throw Error('fixture not found ' + a);
      body = body.replaceAll(a, b);
    }
    writeFileSync(dest, body);
  };
  try {
    git('init', '-q', '-b', 'main', '--template=');
    mkdirSync(folder);
    write('site', [
      '---',
      'kind: result',
      'state: done',
      'by: Scouting',
      'source: demo/place#1',
      '---',
      '# Market closes at 19:00',
      '',
      'The manager confirmed that the hall is open **until 19:00**. The shoot takes 90 minutes.',
    ]);
    write('plan', [
      '---',
      'kind: result',
      'state: done',
      'by: Producer',
      'uses: ' + pin('site'),
      'source: demo/plan#2',
      '---',
      '# Shoot at 17:00',
      '',
      'I suggest starting at **17:00**. We will finish by 18:30. That leaves at least half an hour before closing.',
      '',
      '## Plan',
      '- Enter through the stalls',
      '- Interview a vendor',
      '- Wide shot near the exit',
    ]);
    write('decision', [
      '---',
      'kind: decision',
      'state: done',
      'by: You',
      'needs: You',
      'source: demo/chat#3',
      'uses: ' + pin('plan'),
      '---',
      '# Approved 17:00',
      '',
      '> Let’s start at 17:00.',
      '',
      'We chose the time in chat. A new time from the producer will need a fresh reply.',
    ]);
    write('shots', [
      '---',
      'kind: task',
      'state: done',
      'by: Director',
      'source: demo/shotlist#4',
      'uses: ' + pin('decision'),
      '---',
      '# Shots from 17:00',
      '',
      '**17:00** — wide shot. 17:20 — close-ups. 17:45 — interview. 18:30 — wrap.',
    ]);
    write('tracks', [
      '---',
      'kind: result',
      'state: done',
      'by: Editor',
      'source: demo/music#5',
      '---',
      '# Two tracks for the video',
      '',
      'I found two tracks. We can publish the first one. We need to check the jazz license with the rights holder.',
    ]);
    write('rights', [
      '---',
      'kind: question',
      'state: me',
      'by: Editor',
      'needs: Anna',
      'source: demo/music#6',
      'uses: ' + pin('tracks'),
      'ask: Anna, does the contract allow us to publish the jazz version?',
      '---',
      '# Can we use jazz?',
      '',
      'Anna has the contract. The editor needs her answer before adding the track. The shoot time has no effect on music rights.',
    ]);
    const inbox = ['demo/chat#3', 'demo/music#6 rights Does the license cover the jazz track?'];
    writeFileSync(join(folder, 'inbox.txt'), inbox.join('\n') + '\n');
    save(0);
    change('site', [
      ['19:00', unchanged ? '20:00' : '16:00'],
      ['place#1', 'place#7'],
    ]);
    save(1);
    if (unchanged) {
      confirm('plan', 'demo/plan#8');
      save(2);
      const snapshots = series(folder, 3);
      return { snapshots, data: project(snapshots) };
    }
    change('plan', [
      ['17:00', '14:00'],
      ['18:30', '15:30'],
      ['plan#2', 'plan#8'],
    ]);
    confirm('plan');
    save(2);
    const example = readDirectory(folder).files;
    example.set('inbox.txt', inbox.join('\n') + '\n');
    change('decision', [
      ['17:00', '14:00'],
      ['Let’s start at', 'Move it to'],
      ['We chose the time', 'We changed the time'],
    ]);
    confirm('decision', 'demo/chat#9');
    writeFileSync(join(folder, 'inbox.txt'), [...inbox, 'demo/chat#9'].join('\n') + '\n');
    save(3);
    change('shots', [
      ['17:', '14:'],
      ['18:30', '15:30'],
      ['shotlist#4', 'shotlist#10'],
    ]);
    confirm('shots');
    save(4);
    const snapshots = series(folder, 5);
    if (snapshots.length !== 5) throw Error('expected exactly five revisions');
    const data = project(snapshots);
    data.alternative = replay(true).data;
    return { snapshots, example, data };
  } finally {
    rmSync(home, { recursive: true });
  }
}

// The third revision as a folder. The new time still needs a human reply.
export function marketNotes(t) {
  const folder = mkdtempSync(join(tmpdir(), 'mm-market-notes-'));
  t.after(() => rmSync(folder, { recursive: true }));
  for (const [file, text] of replay().example) writeFileSync(join(folder, file), text);
  return folder;
}
