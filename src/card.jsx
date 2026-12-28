import React from 'react';
import {
  ArrowDownLeft, ArrowUpRight, ChevronDown, ChevronRight, CircleCheck, Search,
  CirclePause, CircleX, Clock3, FileText, FolderOpen, GitMerge, Layers, Lightbulb,
  MessageCircleQuestion, Paperclip, SquareCheckBig, Target, TriangleAlert, UserRound,
} from 'lucide-react';

export const kinds = {
  topic: FolderOpen,
  question: MessageCircleQuestion,
  goal: Target,
  synthesis: Layers,
  idea: Lightbulb,
  decision: GitMerge,
  report: FileText,
  result: FileText,
  task: SquareCheckBig,
};
export const states = {
  active: Clock3,
  done: CircleCheck,
  pause: CirclePause,
  cancel: CircleX,
  me: UserRound,
  them: Clock3,
  idea: Lightbulb,
  review: Search,
};

// A stale input and a completed assignment can coexist. Neither implies the other.
export function CardMeta({ kind, label, number, state, status, warning, bundle, compact, icon, custom }) {
  const Kind = bundle ? Layers : icon || (Object.hasOwn(kinds, kind) ? kinds[kind] : FileText);
  const State = Object.hasOwn(states, state) && states[state];
  return (
    <div className="cardMeta">
      <Kind className="kindMark" aria-hidden="true" />
      {number && <b className="serial">{number}</b>}
      {(!compact || bundle) && <span className="roleName">{label}</span>}
      {warning && <TriangleAlert className="reviewMark" role="img" aria-label={warning} />}
      {State && <span className="cardStatus" data-state={state}>
        <State data-state={state} className="stateMark" role="img" aria-label={status} />
        {!compact && <span className={custom ? "cardFoot" : undefined} aria-hidden="true">{status}</span>}
      </span>}
    </div>
  );
}

const counters = [
  ['sources', Paperclip, 'Sources'],
  ['incoming', ArrowDownLeft, 'Incoming links'],
  ['outgoing', ArrowUpRight, 'Outgoing links'],
];

export function CardFooter({ counts, bundle, labels, onOpen }) {
  return (
    <div className="cardFooter">
      {counters.map(([key, Icon, fallback]) => {
        const value = counts[key];
        const description = (labels?.[key] ?? fallback) + ' · ' + value;
        const content = <><Icon aria-hidden="true" />{value}</>;
        return value && !bundle && onOpen ? (
          <button key={key} className="cardCount nodrag nopan" data-counter={key}
            aria-label={description} onClick={(event) => {
              event.stopPropagation();
              onOpen(key, event.currentTarget);
            }}>{content}</button>
        ) : (
          <span key={key} className="cardCount" data-counter={key} data-empty={!value || undefined}
            aria-label={description}>{content}</span>
        );
      })}
      <span className="cardCue" aria-hidden="true">
        {bundle ? <>{labels?.expand ?? 'Expand'}<ChevronDown /></> : <ChevronRight />}
      </span>
    </div>
  );
}
