import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { withTopics } from '../core/topics.mjs';
import { audit } from '../core/audit.mjs';
import { gitCoverage } from '../adapters/git-coverage.mjs';
import { series } from '../adapters/notes.mjs';
import { isDocumentProject } from '../adapters/project-files.mjs';
import { documentStory } from '../adapters/document-view.mjs';
import { project } from './present.mjs';
import { workItems, openStepsBrief } from '../core/model.mjs';

// Describe recorded work, without inferring priority or progress from file order.
// The reader already handles questions, changed inputs and gaps for each person.
function workBrief(frame) {
  if (
    frame.audit?.pending ||
    frame.missingRefs.length ||
    frame.prompts.some((p) => p.issue) ||
    frame.nodes.some((n) => n.state === 'me' || n.freshness !== 'current')
  )
    return;

  const { goal, steps, active } = workItems(frame);
  const waiting = steps.filter((n) => n.state === 'them');
  const paused = steps.filter((n) => n.state === 'pause');
  const results = steps.filter((n) => n.kind === 'result' && n.state === 'done');

  if (goal?.state === 'cancel')
    return { title: 'Goal cancelled', summary: goal.reason || goal.title, focus: goal.id, action: 'Go to goal' };
  if (goal?.state === 'pause')
    return { title: 'Paused', summary: goal.reason || goal.title, focus: goal.id, action: 'Go to goal' };
  if (goal?.state === 'them')
    return {
      title: 'Awaiting reply',
      summary: [goal.needs, goal.reason || goal.title].filter(Boolean).join(' · '),
      focus: goal.id,
      action: 'Go to goal',
    };
  const current = active.length ? active : waiting.length ? waiting : paused;
  if (current.length === 1) {
    const [n] = current;
    const status = n.state === 'pause' ? 'Paused' : n.state === 'them' ? 'Awaiting reply' : 'In progress';
    const person = n.state === 'them' ? n.needs : n.by;
    return {
      title: n.title,
      summary: [status, person, n.reason].filter(Boolean).join(' · '),
      focus: n.id,
      action: 'Go to step',
    };
  }
  if (current.length) return openStepsBrief({ active, waiting, paused, results });
  if (results.length === 1) {
    const [n] = results;
    return {
      title: n.title,
      summary: ['Report ready', n.by].filter(Boolean).join(' · '),
      focus: n.id,
      action: 'Open report',
    };
  }
  if (results.length) return { title: 'Results', summary: 'Completed reports · ' + results.length };
  if (goal) return { title: 'Goal', summary: goal.title, focus: goal.id, action: 'Go to goal' };
  const count = (state) => steps.filter((n) => n.state === state).length;
  return {
    title: 'Work status',
    summary: ['Done · ' + count('done'), 'Cancelled · ' + count('cancel'), 'Ideas · ' + count('idea')].join(' / '),
  };
}

export function options(args, allowed) {
  const opts = Object.create(null);
  while (args.length) {
    const flag = args.shift();
    if (!Object.hasOwn(allowed, flag) || Object.hasOwn(opts, flag))
      throw Error('unknown or repeated option ' + flag);
    const value = allowed[flag] ? args.shift() : true;
    if (!value || String(value).startsWith('--')) throw Error('missing value for ' + flag);
    opts[flag] = value;
  }
  return opts;
}

export function construct(dir, flags) {
  const limit = flags['--history'];
  if (limit !== undefined && !/^([1-9]|[12][0-9]|30)$/.test(limit))
    throw Error('history must be between 1 and 30');
  if (isDocumentProject(dir)) return documentStory(dir,flags);
  const snaps = series(dir, Number(limit) || 0);
  const data = project(snaps, { title: flags['--title'], authored: !!flags['--topics'] });
  if (flags['--topics']) {
    const topics = JSON.parse(readFileSync(flags['--topics'], 'utf8'));
    data.frames = data.frames.map((f) => withTopics(f, topics));
    data.resetOnStep = true;
  }
  const current = data.frames.at(-1);
  if (flags['--audit']) current.audit = audit(snaps.at(-1).graph, readFileSync(flags['--audit'], 'utf8'));
  // The checked-out projects describe the present. Never project their HEADs
  // onto older note revisions or use them as inputs to a decision's hash.
  if (flags['--git']) current.git = gitCoverage(flags['--git'], current.nodes);
  for (const frame of data.frames) frame.caption ??= workBrief(frame);
  return data;
}

// One foreground process, one writer. Poll after the previous run completes
// so that slow Git reads never overlap. A failed build leaves the last file
// intact and exits through the CLI's normal error handler.
export async function buildSnapshots(dir, flags, write) {
  const interval = flags['--watch'];
  if (interval !== undefined && (!/^[1-9]\d{0,3}$/.test(interval) || +interval < 2 || +interval > 3600))
    throw Error('--watch expects a polling interval of 2 to 3600 seconds');
  if (!interval) return write(construct(dir, flags));
  let published;
  for (;;) {
    const data = construct(dir, flags);
    const git = data.frames.at(-1).git;
    // A check time alone must not trigger another write.
    const fingerprint = createHash('sha256')
      .update(JSON.stringify(data, function (key, value) {
        return this === git && key === 'checkedAt' ? undefined : value;
      }))
      .digest('hex');
    if (fingerprint !== published) {
      await write(data);
      published = fingerprint;
    }
    await delay(+interval * 1000);
  }
}
