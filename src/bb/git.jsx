import React, { useMemo, useRef, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, GitCommitHorizontal } from 'lucide-react';

const short = (s) => s.slice(0, 8);

export function summarizeGit(git, lookup) {
  if (!git) return null;
  const { checkedAt, missing } = git;
  const repositories = git.repositories.map(({ commits, ...repo }) => {
    const unlinked = [],
      linked = [];
    for (const { sha, nodes } of commits) {
      if (nodes.length) linked.push({ sha, nodes: nodes.map((id) => lookup.get(id)) });
      else unlinked.push(sha);
    }
    return { ...repo, unlinked, linked };
  });
  repositories.sort((a, b) => b.unlinked.length - a.unlinked.length);
  const unlinked = repositories.reduce((sum, repo) => sum + repo.unlinked.length, 0);
  const linked = repositories.reduce((sum, repo) => sum + repo.linked.length, 0);
  const dirty = repositories.some(({ worktree: w }) => w && (w.staged || w.unstaged || w.untracked));
  const unknown = missing || repositories.some((repo) => !repo.worktree);
  const incomplete = missing || repositories.some((repo) => !repo.complete);
  const partial = incomplete || unknown || !checkedAt;
  const countsKnown = !incomplete || unlinked + linked > 0;
  const folder = dirty
    ? 'Working tree has changes'
    : unknown
      ? 'Working tree status unknown'
      : 'Working tree clean';
  return { checkedAt, repositories, unlinked, linked, countsKnown, folder, partial, missing };
}

// Bound the number of rendered rows at every level, including a single
// commit attached to many notes. Pages for linked commits are independent.
function Pages({ rows, size, label, children }) {
  const [offset, setOffset] = useState(0);
  const end = Math.min(rows.length, offset + size);
  return (
    <>
      {rows.length > size && (
        <span className="gitPages">
          <button
            type="button"
            aria-label={'Back · ' + label}
            disabled={!offset}
            onClick={() => setOffset(offset - size)}
          >
            <ChevronLeft size={15} />
          </button>
          <span aria-live="polite">
            {offset + 1}–{end} of {rows.length}
          </span>
          <button
            type="button"
            aria-label={'Next · ' + label}
            disabled={end === rows.length}
            onClick={() => setOffset(end)}
          >
            <ChevronRight size={15} />
          </button>
        </span>
      )}
      {rows.slice(offset, end).map(children)}
    </>
  );
}

function Linked({ repo, node, openNode }) {
  return (
    <div className="gitLinked">
      <b>{node ? repo.name : 'Linked'} · {repo.linked.length}</b>
      <Pages rows={repo.linked} size={5} label={'Linked commits · ' + repo.name}>
        {(commit) => (
          <div className="gitCommit" key={commit.sha}>
            <code>{short(commit.sha)}</code>
            <div>
              <Pages
                rows={commit.nodes.filter((n) => n.id !== node?.id)}
                size={3}
                label={'Nodes · ' + short(commit.sha)}
              >
                {(n) => (
                  <button type="button" key={n.id} onClick={() => openNode(n.id)}>
                    <span>{n.title}</span> <ArrowRight size={13} />
                  </button>
                )}
              </Pages>
            </div>
          </div>
        )}
      </Pages>
    </div>
  );
}

function Repository({ repo, openNode }) {
  const { name, base, head, complete, reason, worktree, unlinked, linked } = repo;
  return (
    <section className="gitRepo">
      <h4>
        <strong>{name}</strong>
        <span>
          Range <code>{short(base)}..{head ? short(head) : '?'}</code>
        </span>
      </h4>
      {!complete && (
        <p className="gitWarning">
          Partial check. {reason || (!head && 'Final commit unknown.')}
        </p>
      )}
      {unlinked.length > 0 && (
        <div className="gitUnlinked">
          <b>Unlinked · {unlinked.length}</b>
          <Pages rows={unlinked} size={8} label={'Unlinked commits · ' + name}>
            {(hash) => <code key={hash}>{short(hash)}</code>}
          </Pages>
        </div>
      )}
      {linked.length > 0 && <Linked repo={repo} openNode={openNode} />}
      {!linked.length && !unlinked.length && (
        <p>{complete ? 'This range has no commits.' : 'Commit list unavailable.'}</p>
      )}
      <div className="gitWorktree">
        <b>Working tree</b>
        {worktree ? (
          <>
            <span>Staged · {worktree.staged}</span>
            <span>Unstaged · {worktree.unstaged}</span>
            <span>Untracked · {worktree.untracked}</span>
          </>
        ) : (
          <span className="gitWarning">Status unavailable</span>
        )}
      </div>
    </section>
  );
}

export function GitReport({ git, openNode }) {
  const panel = useRef(null);
  const { checkedAt, repositories, unlinked, linked, countsKnown, folder, partial, missing } = git;
  const jump = (id) => {
    panel.current.open = false;
    openNode(id);
  };
  return (
    <details className="gitReport" ref={panel}>
      <summary>
        <GitCommitHorizontal size={16} />
        <span className="gitTotals">
          <strong>Git · Commits</strong>
          {countsKnown ? (
            <>
              <span className={unlinked ? 'gitWarning' : ''}>Unlinked · {unlinked}</span>
              <span>Linked · {linked}</span>
            </>
          ) : (
            <span>Commit count unknown</span>
          )}
          <span>{folder}</span>
          {partial && <b className="gitWarning">Incomplete data</b>}
        </span>
      </summary>
      <div className="gitBody">
        {checkedAt ? (
          <span>
            Review · <time dateTime={checkedAt}>{checkedAt.slice(0, 10)} {checkedAt.slice(11, 19)} UTC</time>
          </span>
        ) : (
          <span className="gitWarning">Check time unavailable</span>
        )}
        {missing && <p className="gitWarning">Some repository data could not be read.</p>}
        <Pages rows={repositories} size={2} label="Repositories">
          {(repo) => <Repository repo={repo} key={repo.name} openNode={jump} />}
        </Pages>
        <small>
          A file can appear in several categories. Linking a commit does not confirm completion of a task.
        </small>
      </div>
    </details>
  );
}

export function GitBindings({ git, node, openNode }) {
  const repositories = useMemo(
    () =>
      git.repositories
        .map((repo) => ({
          name: repo.name,
          linked: repo.linked.filter((commit) => commit.nodes.some((n) => n.id === node.id)),
        }))
        .filter((repo) => repo.linked.length),
    [git, node.id],
  );
  if (!repositories.length) return null;
  const total = repositories.reduce((sum, repo) => sum + repo.linked.length, 0);
  return (
    <details className="gitBindings">
      <summary>Links to Git · {total}</summary>
      <Pages rows={repositories} size={2} label="Repositories for this node">
        {(repo) => <Linked key={repo.name} repo={repo} node={node} openNode={openNode} />}
      </Pages>
    </details>
  );
}
