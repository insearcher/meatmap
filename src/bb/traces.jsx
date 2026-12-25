import React from 'react';
import { Clock3, CornerDownRight, MessagesSquare } from 'lucide-react';
import { messageRef } from '../../core/materials.mjs';
import mark from '../../brand/mm.svg';

const logo = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(mark);
export function Wordmark({ title, label }) {
  const project = title && !/^meat\s+map$/i.test(title.trim()) && <strong>{title}</strong>;
  return (
    <div className={label ? 'meatMark' : 'identity'}>
      <img className="mark" height="20" width="35" src={logo} alt="Meat Map" />
      {label ? (
        <div>
          {project}
          <span>{label}</span>
        </div>
      ) : (
        project
      )}
    </div>
  );
}
const clock = (ms) => new Date(ms).toISOString().slice(11, 19);
const duration = (ms) => {
  const s = Math.round(ms / 1000);
  return s >= 60 ? Math.floor(s / 60) + ' min ' + (s % 60) + ' s' : s + ' s';
};

export function Parallel({ lanes, openNode }) {
  if (!lanes?.length) return null;
  if (lanes.some((l) => !Array.isArray(l.spans) || !l.spans.length)) return null;
  const spans = lanes.flatMap((l) => l.spans);
  const from = Math.min(...spans.map((s) => s.start)),
    to = Math.max(...spans.map((s) => s.end));
  const valid =
    to > from &&
    spans.every(
      (s) =>
        Number.isFinite(s.start) &&
        Number.isFinite(s.end) &&
        Math.abs(s.start) < 8.64e15 &&
        Math.abs(s.end) < 8.64e15 &&
        s.end > s.start,
    );
  if (!valid) return null;
  return (
    <details className="runTimes">
      <summary>
        <Clock3 size={14} /> Parallel work <b>{lanes.length}</b>
        <span>{duration(to - from)}</span>
      </summary>
      <div className="runBody">
        <div className="runScale">
          <span>{clock(from)} UTC</span>
          <span>{clock(to)}</span>
        </div>
        {lanes.map((l, i) => (
          <div className="timeLane" key={i}>
            <button onClick={() => openNode(l.spans[0].node)}>{l.title}</button>
            <div>
              {l.spans.map((s, k) => (
                <button
                  key={k}
                  className={k ? 'followUp' : 'mainRun'}
                  data-segment={s.node}
                  aria-label={l.title + ' · ' + s.label + ' · ' + duration(s.end - s.start)}
                  title={s.label + ' · ' + clock(s.start) + ' – ' + clock(s.end) + ' UTC'}
                  onClick={() => openNode(s.node)}
                  style={{
                    left: ((s.start - from) * 100) / (to - from) + '%',
                    width: ((s.end - s.start) * 100) / (to - from) + '%',
                  }}
                >
                  <span>{duration(s.end - s.start)}</span>
                  <i>{Math.round((s.end - s.start) / 1000)}s</i>
                </button>
              ))}
            </div>
          </div>
        ))}
        {lanes
          .flatMap((l) => l.spans.slice(1))
          .map((s) => (
            <button key={s.node} className="followLink" onClick={() => openNode(s.node)}>
              <CornerDownRight size={14} />
              {s.label}
            </button>
          ))}
        <small>From assignment to reply, including waiting time. Select a bar to read the result.</small>
      </div>
    </details>
  );
}
export function AuditDetails({ report, receipts, inspector }) {
  if (!report) return null;
  const { unseen, unlisted, onlyEvidence, messages, items } = report;
  const issues = [...new Set([...unseen, ...unlisted, ...report.gaps.map((g) => g.key)])];
  return (
    <details ref={inspector} className={'inbound' + (report.pending ? ' hasGaps' : '')}>
      <summary>
        <MessagesSquare size={14} />{' '}
        {unseen.length
          ? 'Unlinked · ' + unseen.length
          : issues.length
            ? 'Check incoming requests · ' + issues.length
            : 'Linked · ' + messages + ' of ' + messages}
      </summary>
      <div className="auditBody">
        <p>
          {messages} incoming records · {items} individual items. Replies and confirmations only ·{' '}
          {onlyEvidence.length}.
        </p>
        {unseen.length > 0 && (
          <p>
            No matching node — {unseen.length}. Linked records outside the original list —{' '}
            {unlisted.filter((k) => !unseen.includes(k)).length}.
          </p>
        )}
        {issues.map((key) => (
          <div key={key} className="auditLine">
            <strong>
              {unseen.includes(key) ? 'No node' : unlisted.includes(key) ? 'Outside list' : 'Check item'}
            </strong>
            <Receipt address={key} receipts={receipts} preview={unseen.includes(key)} />
          </div>
        ))}
        <small>
          The check compares addresses against an independent list. A person or agent determines
          how many tasks each message contains.
        </small>
      </div>
    </details>
  );
}
export function Receipt({ address, receipts, preview }) {
  const ref = receipts && Object.hasOwn(receipts, address) ? receipts[address] : null;
  const addressView = (
    <>
      <code className="srcKey">{address}</code>
      {document.documentElement.hasAttribute('data-mm-bb') &&
        messageRef.test(address) && (
          <button type="button" className="basis" data-mm-source={address}>
            Open message in BB
          </button>
        )}
    </>
  );
  if (!ref) return addressView;
  return (
    <details className="receipt">
      <summary>
        {ref.name}
        {preview && <span className="inlineQuote"> · {ref.quote || ref.summary}</span>}
      </summary>
      {!preview && (ref.quote ? <blockquote>{ref.quote}</blockquote> : <p>{ref.summary}</p>)}
      {addressView}
    </details>
  );
}
