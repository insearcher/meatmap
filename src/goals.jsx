import React, { useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight, CircleCheck, CirclePause, Clock3, CornerUpRight, Flag, Hourglass, Signpost, Target, UserRound } from 'lucide-react';
import { cardTone } from '../core/card-data.mjs';
import { goalPath, marksPath, outsidePath } from '../core/goals.mjs';
import { Icon } from './document-icon.jsx';
import { states } from './document-labels.js';

const kinds = { turn: [CornerUpRight, 'Turned aside'], decision: [Flag, 'Decided'], stuck: [Hourglass, 'Stuck'] };
const marks = { active: Clock3, done: CircleCheck, pause: CirclePause, me: UserRound, them: Clock3 };
const shortDay = (day) => new Date(day + 'T00:00:00Z').toLocaleDateString('en', { month: 'short', day: 'numeric', timeZone: 'UTC' });

export function PathSteps({ path, pos, goStep }) {
  return (
    <div className="stepNav" role="group" aria-label="Reading order">
      <button type="button" aria-label="Previous article" disabled={pos < 1} onClick={() => goStep(-1)}><ChevronLeft size={17} /></button>
      <span>{pos < 0 ? '–' : pos + 1} / {path.members.length}</span>
      <button type="button" aria-label="Next article" disabled={pos + 1 >= path.members.length} onClick={() => goStep(1)}><ChevronRight size={17} /></button>
    </div>
  );
}

// The mark hangs under the card, so the arrow into the card stays visible.
// Rows sit closer in a map that runs left to right, so the text keeps to one line.
export function CardMark({ mark, mini, vertical }) {
  const [Kind, name] = kinds[mark.kind];
  return (
    <div className="cardMark" data-mark={mark.kind} data-lines={vertical ? 2 : 1} title={mark.text}>
      <Kind role="img" aria-label={name} />
      {!mini && <span>{mark.text}</span>}
      {mark.more > 0 && <small>+{mark.more}</small>}
    </div>
  );
}

function MarkList({ marks, show, reading }) {
  return (
    <ol className="markList">
      {marks.map((mark, i) => {
        const [Kind, name] = kinds[mark.kind], day = shortDay(mark.day);
        return (
          <li key={mark.page}>
            {day !== (i && shortDay(marks[i - 1].day)) && <em>{day}</em>}
            <button type="button" data-mark={mark.kind} data-mark-page={mark.page}
              aria-current={mark.page === reading ? 'true' : undefined} onClick={() => show(mark.page)}>
              <Kind role="img" aria-label={name} />
              <span>{mark.text}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function GoalList({ goals, active, pick, read, show, reading }) {
  return (
    <div className="actions goalPanel">
      <button type="button" className="goalLine" data-goal-page="" onClick={() => read(goals.page)}>
        <Target aria-hidden="true" />
        <span><em>Long-term</em><strong>{goals.title}</strong></span>
      </button>
      {goals.current.map((goal) => {
        const id = goalPath(goal.id), Mark = goal.now ? marks[goal.state] : Target;
        return (
          <button key={id} type="button" className="goalLine" data-tone={goal.now && cardTone(goal.state)} data-path-id={id}
            aria-pressed={active?.id === id} aria-disabled={!goal.members.length} onClick={() => goal.members.length && pick(id)}>
            <Mark className="goalMark" role="img" aria-label={goal.now ? states[goal.state] : 'Not checked'} />
            <span>
              <strong>{goal.label}</strong>
              {goal.now ?? 'Not checked yet'}
              {(active?.id === id || !goal.members.length) && <em>Done when: {goal.done}</em>}
            </span>
            <small>{goal.members.length}</small>
          </button>
        );
      })}
      {goals.outside.length > 0 && (
        <button type="button" data-path-id={outsidePath} aria-pressed={active?.id === outsidePath} onClick={() => pick(outsidePath)}>
          <Icon name="unfold" />
          <span>Outside current goals</span>
          <small>{goals.outside.length}</small>
        </button>
      )}
      {goals.marks && (
        <button type="button" data-path-id={marksPath} aria-pressed={active?.id === marksPath} onClick={() => pick(marksPath)}>
          <Signpost aria-hidden="true" />
          <span>Turning points</span>
          <small>{goals.marks.length}</small>
        </button>
      )}
      {active?.id === marksPath && <MarkList marks={goals.marks} show={show} reading={reading} />}
      {goals.check && (
        <button type="button" data-goal-check="" onClick={() => read(goals.check.page)}>
          <Icon name="clock" />
          <span>Course check{goals.check.since > 0 && <em>{goals.check.since} new since</em>}</span>
          <small>{shortDay(goals.check.day)}</small>
        </button>
      )}
    </div>
  );
}

// The button keeps its corner at every level. The window under it is not
// modal, so the reader can move the map while a goal is highlighted.
export function GoalBox({ goals, active, pos, goStep, open, setOpen, pick, clear, read, show, reading }) {
  const toggle = useRef(null), box = useRef(null);
  const label = goals.current.find((goal) => goalPath(goal.id) === active?.id)?.label
    ?? (active?.id === marksPath ? 'Turning points' : 'Outside goals');
  function close() {
    setOpen(false);
    toggle.current?.focus({ preventScroll: true });
  }
  useEffect(() => {
    if (!open) return;
    const first = box.current.querySelector('[aria-pressed=true]') || box.current.querySelector('[data-path-id]');
    first?.focus({ preventScroll: true });
    // Leave Escape to an open dialog. Otherwise close this window before a sidebar.
    function key(event) {
      if (event.key !== 'Escape' || event.isComposing || document.querySelector('[aria-modal=true]')) return;
      event.preventDefault();
      close();
    }
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [open]);
  return (
    <div className="goalBox" data-open={open || undefined}>
      <div className="goalHead">
        {active && (
          <div className="floatTools goalNow" role="group" aria-label="Highlighted goal">
            <span className="goalName" role="status" title={active.title}>{label}</span>
            <PathSteps path={active} pos={pos} goStep={goStep} />
            <button type="button" data-path-clear="" aria-label="Clear highlight" title="Clear highlight"
              onClick={() => { clear(); toggle.current?.focus({ preventScroll: true }); }}>
              <Icon name="close" />
            </button>
          </div>
        )}
        <div className="floatTools">
          <button type="button" className="tool goalToggle" ref={toggle} aria-label="Goals" title="Goals"
            aria-expanded={open} aria-controls="mm-goals" onClick={() => setOpen(!open)}>
            <Target aria-hidden="true" />
          </button>
        </div>
      </div>
      {open && (
        <section className="goalPop" id="mm-goals" aria-label="Goals" ref={box}>
          <div className="dialogTitle">
            <b>Goals</b>
            <button type="button" aria-label="Close goals" title="Close goals" onClick={close}><Icon name="close" /></button>
          </div>
          <GoalList goals={goals} active={active} pick={pick} read={read} show={show} reading={reading} />
        </section>
      )}
    </div>
  );
}
