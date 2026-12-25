import React, { useState, useMemo, useRef } from 'react';
import {
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  GitCommitHorizontal,
  ArrowRight,
  FileText,
  GitFork,
  Clock3,
  AlertTriangle,
  CornerDownRight,
} from 'lucide-react';
import { Wordmark, AuditDetails, Parallel, Receipt } from './traces.jsx';
import { GitReport } from './git.jsx';
import { flowFrames, flowsRight } from '../../integrations/bb/skills/meatmap/scripts/core/flow.mjs';
import { requestFor, matches, openStepsBrief } from '../../integrations/bb/skills/meatmap/scripts/core/model.mjs';

export function Reader({ story, MapView }) {
  const [alternate, setAlternate] = useState(false);
  const current = alternate ? story.alternative : story;
  const { roles, start, demo, alternativeButton } = current;
  // Old snapshots still contain rows that folded back on themselves. Upgrade
  // their geometry in memory while retaining their note IDs and timeline.
  const frames = useMemo(() => {
    // The local HEAD describes only the latest frame, including in search.
    const saved = current.frames.map((frame, i, list) =>
      i < list.length - 1 && frame.git != null ? { ...frame, git: undefined } : frame,
    );
    return saved.every(flowsRight) ? saved : flowFrames(saved);
  }, [current.frames]);
  const [step, setStep] = useState(start);
  const data = useMemo(() => {
    const frame = frames[step];
    const receipts = frame.receipts || story.receipts;
    const earlier = frames.slice(0, step);
    const nodes = frame.nodes.map((original) => {
      // Older snapshots can name the default audience in the author's language.
      const n = !original.needs && roles[0] && (original.state === 'me' || original.kind === 'decision')
        ? { ...original, needs: roles[0] } : original;
      const directed = matches(n, 'me');
      let label = n.label;
      if (n.state === 'me') {
        if (!directed) label = 'Question under review';
        else if (n.needs) label = 'Reply · ' + n.needs;
      }
      if (n.kind === 'decision' && n.state === 'done')
        label = n.freshness === 'current' ? 'Accepted' : 'Previously accepted';
      return { ...n, label, directed };
    });
    return {
      ...frame,
      receipts,
      identity: story.identity,
      // Include every recipient even if a snapshot saved a selected queue.
      person: undefined,
      nodes,
      earlier,
      demo,
      storyLabel: story.label,
    };
  }, [frames, step, roles, demo, story.label, story.receipts, story.identity]);
  const timeline = useMemo(
    () => ({
      frames,
      setStep,
      step,
      demo,
      alternativeButton,
      alternate,
      switchStory() {
        setAlternate(!alternate);
        setStep((alternate ? story : story.alternative).start);
      },
    }),
    [frames, setStep, step, demo, story, alternate, alternativeButton],
  );
  return (
    <div className="snapshots">
      <MapView
        data={data}
        timeline={timeline}
        key={(alternate ? 'alt' : 'main') + (story.resetOnStep ? step : '')}
      />
    </div>
  );
}

function briefFor(m, n, warning) {
  if (m.edition && !n)
    return 'Select a node to read the note and see which decisions it informs.';
  if (!n && m.audit?.pending)
    return 'Some incoming records need review. Check the list above the map.';
  if (!n)
    return warning
      ? 'There is a gap in the incoming list. Check which assignment is missing.'
      : !m.coverage
        ? 'No pending reviews. Coverage is unknown without an incoming list.'
        : 'No pending replies. Every listed item has a link to the map.';
  if (n.freshness === 'missing')
    return 'Source note unavailable. Check the input listed on the node.';
  if (n.reviewer) {
    const dep = n.uses.find((i) => i.condition !== 'same'),
      current = m.lookup.get(dep.target);
    const previous = basis(m, dep.target, dep.pin);
    const what = !dep.pin
      ? 'New input'
      : previous && previous.title !== current.title
        ? 'Previously “' + previous.title + '”, now'
        : 'Input changed';
    const why =
      n.reviewer === 'agent'
        ? 'The agent needs to review the conclusion.'
        : 'Reply needed · ' + requestFor(n) + '.';
    return what + ' “' + current.title + '”. ' + why;
  }
  return 'Reply needed · ' + requestFor(n) + '. ' + (n.ask || 'Open the node and check the original messages.');
}
// Earlier BB snapshots saved the automatic caption without its action.
// Only supply the missing link when both fields match the generated brief.
function readerCaption({ caption, stateLists }) {
  const { active, them, pause, done } = stateLists;
  if (!caption || active.length < 2 || Object.keys(caption).some((k) => k !== 'title' && k !== 'summary'))
    return caption;
  const brief = openStepsBrief({
    active,
    waiting: them,
    paused: pause,
    results: done.filter((n) => n.kind === 'result'),
  });
  return caption.title === brief.title && caption.summary === brief.summary ? brief : caption;
}
// A system picker keeps platform keyboard, search and touch behavior.
export function SelectField(props) {
  return (
    <span className="selectField">
      <select {...props} />
      <ChevronDown size={16} aria-hidden="true" />
    </span>
  );
}

export function Header({ model: m, timeline, openNode, openMode, git, openGitNode }) {
  const { step, setStep, frames, demo } = timeline;
  const prev = () => setStep((i) => Math.max(0, i - 1));
  const next = () => setStep((i) => Math.min(frames.length - 1, i + 1));
  const inspector = useRef(null);
  const c = readerCaption(m),
    nReview = m.stateLists.review.length;
  const flagged = m.stateLists.me[0] || m.stateLists.review[0];
  const target = c?.focus || flagged?.id;
  const showActive = c?.filter === 'active' && m.stateLists.active.length > 1;
  const modified = m.nodes.filter((n) => n.delta);
  const removed = (m.earlier.at(-1)?.nodes || []).filter((n) => !m.lookup.has(n.id));
  const gaps = m.prompts.filter((p) => p.issue);
  const warning = gaps.length + m.missingRefs.length;
  return (
    <div className="historyUI">
      <header className="storyTop">
        {m.identity ? (
          <Wordmark title={m.title} label={m.identity} />
        ) : (
          <div className="storyName">
            <GitFork size={16} />
            <strong>{m.title}</strong>
            {(demo || m.storyLabel) && <small>{m.storyLabel || 'Fictional example'}</small>}
          </div>
        )}
        {m.identity && <small className="mapLabel">{m.storyLabel}</small>}
      </header>
      {frames.length > 1 && (
        <nav className="storyStrip" aria-label="Project history">
          <button className="btn stepPrev" aria-label="Previous version" onClick={prev} disabled={!step}>
            <ChevronLeft size={17} />
          </button>
          {frames.length < 7 ? (
            <div className="chapters">
              {frames.map((snap, i) => (
                <button
                  key={i}
                  data-step={i}
                  title={(snap.caption?.title || 'Snapshot') + ' · ' + snap.date}
                  aria-label={i + 1 + ' · ' + (snap.caption?.short || snap.date)}
                  aria-current={step === i ? 'step' : undefined}
                  className={i <= step ? 'passed' : ''}
                  onClick={() => setStep(i)}
                >
                  <i>{i + 1}</i>
                  <span>{snap.caption?.short || snap.date}</span>
                </button>
              ))}
            </div>
          ) : (
            <SelectField
              className="revisionSelector"
              aria-label="Version"
              title={frames[step].date}
              value={step}
              onChange={(e) => setStep(+e.target.value)}
            >
              {frames.map((s, i) => (
                <option key={i} value={i}>
                  {i + 1} / {frames.length} · {s.date}
                </option>
              ))}
            </SelectField>
          )}
          <button
            className="btn stepNext"
            aria-label="Next version"
            onClick={next}
            disabled={step === frames.length - 1}
          >
            <ChevronRight size={17} />
          </button>
        </nav>
      )}
      <section className={'brief ' + (nReview ? 'attention' : '')} aria-live="polite">
        <div>
          <h2>{c?.title || flagged?.title || 'Current snapshot'}</h2>
          <p>{c?.summary || briefFor(m, flagged, warning)}</p>
          {timeline.alternativeButton && (
            <button
              type="button"
              className="tryCase"
              aria-pressed={timeline.alternate}
              onClick={timeline.switchStory}
            >
              <GitFork size={13} />
              {timeline.alternativeButton}
            </button>
          )}
        </div>
        {(target || c?.showAudit || showActive) && (
          <button
            className="jumpBrief"
            onClick={() => {
              if (c?.showAudit && inspector.current) {
                const el = inspector.current;
                el.open = !el.open;
                if (el.open) el.querySelector('summary')?.focus({ preventScroll: true });
                return;
              }
              if (target) openNode(target);
              else if (showActive) openMode('active', { toggle: false });
            }}
          >
            {c?.action || 'Go to node'} <ArrowRight size={14} />
          </button>
        )}
      </section>
      {(m.audit || m.lanes?.length || git) && (
        <div className="evidenceLine" key={'log' + step}>
          <Parallel lanes={m.lanes} openNode={openNode} />
          <AuditDetails report={m.audit} receipts={m.receipts} inspector={inspector} />
          {git && <GitReport git={git} openNode={openGitNode} />}
        </div>
      )}
      {((!demo && (modified.length + removed.length > 0 || m.coverage > 0)) ||
        warning > 0 ||
        (m.storyLabel && m.coverage > 0)) && (
        <div className="exceptions" key={'changes' + step}>
          {(warning > 0 || (!demo && m.coverage > 0) || (m.storyLabel && m.coverage > 0)) && (
            <details key={step} className={warning ? 'coverage' : ''} open={!!warning}>
              <summary>
                {warning
                  ? 'Map gaps · ' + warning
                  : m.audit
                    ? 'Assignments'
                    : 'Linked items · ' + m.coverage}
              </summary>
              {m.audit && (
                <p>
                  One message can contain several tasks. Separate items —{' '}
                  {m.prompts.filter((p) => p.id).length}, context records —{' '}
                  {m.prompts.filter((p) => !p.id).length}.
                </p>
              )}
              {m.prompts.map((p, i) => (
                <div className={'promptLine ' + (p.issue ? 'gap' : 'ok')} key={i}>
                  <span>{p.issue ? '!' : '✓'}</span>
                  <div>
                    <b>{p.title || p.key}</b>
                    {p.issue && (
                      <p>
                        {
                          {
                            unlinked: 'No node cites this source.',
                            unassigned: 'This item has no dedicated node.',
                            'wrong-source': 'The required message is missing from the node.',
                            'no-answer': 'Closed without a link to a reply or cancellation.',
                          }[p.issue]
                        }
                      </p>
                    )}
                    {m.lookup.has(p.id) && (
                      <button onClick={() => openNode(p.id)}>{m.lookup.get(p.id).title} →</button>
                    )}
                    {p.title && <code>{p.key}</code>}
                  </div>
                </div>
              ))}
              {m.missingRefs.map((p) => (
                <p key={p.node + '#' + p.target}>
                  {p.node} references a missing note {p.target}.
                </p>
              ))}
              <small>
                Only the supplied list is checked. A link alone cannot establish that someone
                answered.
              </small>
            </details>
          )}
          {!demo && modified.length + removed.length > 0 && (
            <details>
              <summary>Changes · {modified.length + removed.length}</summary>
              {modified.map((n) => (
                <button key={n.id} onClick={() => openNode(n.id)}>
                  {n.delta === 'added'
                    ? 'Added'
                    : n.delta === 'edited'
                      ? 'Edited'
                      : 'Metadata changed'}{' '}
                  · {n.title}
                </button>
              ))}
              {removed.map((n) => (
                <p key={n.id}>Removed · {n.title}</p>
              ))}
            </details>
          )}
        </div>
      )}
    </div>
  );
}

const short = (sha) => sha?.slice(0, 8) || '—';
export function flagLabel(n) {
  if (n.freshness === 'blocked') return 'Awaiting review';
  if (n.freshness === 'missing') return 'Missing source';
  if (n.freshness === 'review')
    return n.reviewer === 'person' ? 'Reply · ' + requestFor(n) : 'Agent review';
  return '';
}
export function Badge({ n }) {
  const label = flagLabel(n);
  if (!label && !n.delta) return null;
  const Icon = label ? (n.freshness === 'blocked' ? Clock3 : AlertTriangle) : GitCommitHorizontal;
  return (
    <span className={'reviewBadge mark-' + (label ? n.freshness : 'new')}>
      <Icon size={13} />
      {label || (n.delta === 'updated' ? 'Links updated' : n.delta === 'added' ? 'New node' : 'Changed')}
    </span>
  );
}

function basis(model, id, pin) {
  for (let i = model.earlier.length - 1; i >= 0; i--) {
    const candidate = model.earlier[i].nodes.find((n) => n.id === id && n.revision === pin);
    if (candidate) return candidate;
  }
}
export function Review({ n, model, openNode, Markdown }) {
  if (!n.file) return null;
  const changed = n.uses.filter((d) => d.condition !== 'same');
  const pending = n.freshness !== 'current';
  const noteWas = model.earlier.at(-1)?.nodes.find((a) => a.id === n.id);
  return (
    <>
      {pending && (
        <div className={'reviewBox mark-' + n.freshness}>
          <strong>{flagLabel(n)}</strong>
          <p>
            {n.freshness === 'blocked'
              ? 'Review the related nodes first.'
              : n.freshness === 'missing'
                ? 'An input is missing from this folder. Restore it or clarify the link in chat.'
                : n.reviewer === 'person'
                  ? changed.some((c) => c.pin)
                    ? 'The earlier decision stands until it is confirmed or revised in chat.'
                    : 'This input needs confirmation in chat.'
                  : 'Check the conclusion against the new version. It may still hold.'}
          </p>
          {n.blockedBy.map((id) => (
            <button className="basis" key={id} onClick={() => openNode(id)}>
              <CornerDownRight size={14} />
              {model.lookup.get(id)?.title}
            </button>
          ))}
          {changed.map((u) => {
            const was = basis(model, u.target, u.pin),
              now = model.lookup.get(u.target);
            return (
              <div className="diffClaim" key={u.target}>
                <div>
                  <small>Before</small>
                  <span>
                    {was?.title || (!u.pin ? 'No review yet' : 'Version ' + short(u.pin) + ' outside snapshot')}
                  </span>
                </div>
                <div>
                  <small>Now</small>
                  {now ? (
                    <button onClick={() => openNode(now.id)}>
                      {now.title} <ArrowRight size={13} />
                    </button>
                  ) : (
                    <span>Missing file · {u.target}</span>
                  )}
                </div>
                {was && now && (
                  <details open={was.title === now.title}>
                    <summary>Both notes in full</summary>
                    <h4>{was.title}</h4>
                    <Markdown text={was.note} />
                    <h4>{now.title}</h4>
                    <Markdown text={now.note} />
                  </details>
                )}
              </div>
            );
          })}
        </div>
      )}
      {n.ask && (
        <p className="askBox">
          <strong>Question{n.needs ? ' · ' + n.needs : ''}</strong>
          <br />
          {n.ask}
        </p>
      )}
      {n.reason && <p className="askBox">{n.reason}</p>}
      {n.delta === 'edited' && noteWas && (
        <details className="wasNote">
          <summary>Previously · {noteWas.title}</summary>
          <Markdown text={noteWas.note} />
        </details>
      )}
    </>
  );
}

export function FileSources({ n, model }) {
  if (model.edition)
    return (
      <div className="fileSources">
        <h4>Reader note</h4>
        <p>{model.scope}</p>
        {n.uses.length > 0 && (
          <>
            <h4>Supporting material</h4>
            {n.uses.map((u) => (
              <p className="pin" key={u.target}>
                {model.lookup.get(u.target)?.title}
              </p>
            ))}
          </>
        )}
      </div>
    );
  return (
    <div className="fileSources">
      <h4>Note</h4>
      <div className="fileTag">
        <FileText size={15} />
        <code>{n.file}</code>
      </div>
      <p>
        Content version <code>{n.revision}</code>
      </p>
      {model.sha && (
        <details>
          <summary>Git snapshot · {short(model.sha)}</summary>
          <code>{model.sha}</code>
        </details>
      )}
      {n.answer && (
        <>
          <h4>Reply or cancellation</h4>
          <Receipt address={n.answer} receipts={model.receipts} />
        </>
      )}
      {n.checked && (
        <>
          <h4>Last confirmation</h4>
          <Receipt address={n.checked} receipts={model.receipts} />
        </>
      )}
      <h4>Original messages</h4>
      {n.evidence.map((s) => (
        <Receipt address={s} receipts={model.receipts} key={s} />
      ))}
      {!n.evidence.length && <p>No messages listed in the note.</p>}
      {n.uses.length > 0 && (
        <>
          <h4>Input versions</h4>
          {n.uses.map((u) => (
            <div className="pin" key={u.target}>
              {model.lookup.get(u.target)?.file || u.target}
              <p>
                <code>{short(u.pin)}</code> → <code>{short(u.current)}</code>{' '}
                {u.condition === 'same'
                  ? '· matches'
                  : u.condition === 'missing'
                    ? '· missing file'
                    : '· review'}
              </p>
            </div>
          ))}
        </>
      )}
      <p className="sectionDesc">
        {model.receipts
          ? 'Select a heading for a quote or summary. You can select and copy the address.'
          : model.storyLabel
            ? model.storyLabel + '. Select and copy the address in BB.'
            : model.demo
              ? 'All messages and participants are fictional. Versions come from a local test repository in Git.'
              : 'Addresses appear as text. External messages were not fetched.'}
      </p>
    </div>
  );
}
