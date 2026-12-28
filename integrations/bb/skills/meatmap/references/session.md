# Maintain one map across sessions

Use this workflow for flat notes from `0.3.0-alpha.5`. When `project.md` declares `schema: "meatmap/1"`, follow [the document workflow](documents.md). Keep the original notes intact when starting a separate document project.

Follow the [reading direction rules](principles.md). Draw only supported links. The reader starts at the top and places parallel branches side by side. Show all known nodes and independent roots on the same canvas at every width. Use the default layout. Reserve topics for optional navigation.

## Resume and hand off

Read the agreed map's goal, open assignments, pending questions and pause reasons. Reuse its folder, build settings and snapshot name. A handoff names the current owner, work in progress, next step and where the reports live. Keep the main session and its branches together. Label reconstructed stages and respect what was known at each point.

The coordinator records each independent request or question and its source. Give each task a clear outcome and owner. Delegate only within the user's permission. Each branch returns a complete Markdown report per independent result. The author supplies the facts. Preserve the reasoning, evidence, tables and limitations. Link the output and include a next action or stop condition when relevant.

Use the original report address for `answer` and the assignment and delivery notice for `source`. If the full report only exists in the delivery message, link to that message. Use exact BB message links when available. Keep raw conversation and command logs out.

Use a specific subject or task as the heading of each new note, including results and decisions. Follow [the naming rules](labels.md). Check that the titles distinguish neighboring steps even if the answer changes. Preserve received originals. In the body give the starting context, what was tried, the result, why a choice was made and what followed where known. Cite relevant predecessors with `refs`. Keep `uses` for versioned inputs. Mark a reconstruction or summary in the text. If only the sequence is known, leave the reason open. Distinguish the last accepted outcome from any open tests, owners or proposals. Keep the existing flat header format.

## Record a step

Use one Markdown file per node, directly inside the notes folder. The flat header allows one value per line, optionally JSON-quoted. The body starts with a level-one heading. This example uses illustrative addresses and an existing task with id `export`.

```md
---
id: reader
kind: result
state: done
by: Builder
source: room/2, room/8
answer: branch/7
refs: export
---
# Offline access to the menu study

The team needed to review the lunch trial without a connection. We exported the six selected stages to a single HTML file and opened it offline on a laptop.

All six stages were readable there. A phone layout review is still open, so this check covers desktop reading only.
```

| What happened | What to keep |
|---|---|
| A label was corrected in the same export | Edit `reader.md`, preserve `id: reader` and retain the prior source when adding the correction. |
| A phone review was commissioned | Create a task and link its separate report when it arrives. Both results should be readable together. |
| A release plan depends on both reports | Use `uses: reader, phone` for inputs whose versions matter. Use `refs` for context. |
| A new owner takes over the same unfinished step | Update its assignment and handoff evidence. Keep the task id. |

Use `goal`, `task`, `question`, `result`, `decision` and `idea` for the six kinds. Distinguish assignments from findings. Use `active` for ongoing work, `them` for an external dependency, `done` for completed work and `idea` for a proposal. A `pause` needs a reason and a condition for resuming. For `cancel` preserve the cancellation message in `answer` and keep any results already obtained. Record cleanup separately when it has its own outcome.

## Decisions

Use `kind: question`, `state: me`, `needs` and one concrete `ask` when the reader must act. Check the sender and scope of the reply. A worker's report, a reminder or an unanswered proposal cannot establish consent. Keep a proposal separate from the owner's decision.

When the owner answers, keep the question's id and original source. Record `kind: decision`, `state: done`, the human in `by` and their reply in `answer`. Remove `ask` and `needs`. Preserve reviewed inputs. If the answer grants only a private preview, keep wider distribution pending.

## Optional link and revision tools

Run `node "<skill-dir>/scripts/notes.mjs"` followed by a command below.

- `check ./notes --json` shows missing links, blocked inputs, gaps, changed versions and questions waiting for a person. Keep this output private. It includes note text. A clean check can still have open tasks.
- Keep existing `uses` pins. New inputs start as bare ids. When the responsible agent has considered a change, get the current ticket from `check`. Run `review ./notes ID --expect TICKET` for that note. This records the input versions it uses. Recheck before going downstream. Never bulk-approve changes.
- For an affected decision show the prior choice, the changed input and a concrete question. After an explicit reply, update the wording as needed and recheck. Keep the original `answer` and pass the new address directly to `review ./notes ID --expect TICKET --evidence NEW_REPLY` to record it in `checked`. The tool checks freshness. The agent identifies the author.
- For coverage, list expected items independently in `inbox.txt`, for example `room/2 export Build offline reader`. Repeat the address for another task in that message. Use a bare address for context. Compare an independent file with one message address per line via `audit ./notes --json < inputs.txt`. A named completed or cancelled item needs a distinct answer. Handle exit 2 as structural findings and exit 1 as an error. Report what the list covers.
- When rebuilding, pass `--audit inputs.txt` to include the audit in the latest frame. For an agreed history in a Git-backed folder use `--history N` with 1–30 commits. The working version follows if different. A default rebuild shows only one snapshot.

## Project commits

Only check trusted local projects in scope. Keep the UTF-8 JSON settings file outside shared code. Paths resolve from that file. Replace both sample hashes with full commit IDs and use existing note IDs.

```json
{
  "version": 1,
  "repositories": [{
    "name": "app",
    "path": "../app",
    "base": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "links": [{ "sha": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", "nodes": ["reader"] }]
  }]
}
```

Run `node "<skill-dir>/scripts/notes.mjs" check ./notes --git projects.json`. Each of up to eight projects needs a unique short name and a local checkout. The range is `base..HEAD` including merged commits. Use an empty links array for the first check. Review missing links and record one entry per commit with all relevant node IDs. A linked commit alone never closes a task. Treat exit 2 as a request to inspect unlinked commits, incomplete data or other findings. The limit is 200 commits per project. Uncommitted files have separate counts.

Use the same file with `node "<skill-dir>/scripts/make.mjs" ./notes --git projects.json`. Only the latest frame shows repository names, hashes, node links, counts, time and check status. Use `--history N` independently for the note history. For requested foreground polling, add `--watch 10` to make and keep the output outside watched repositories. The interval is 2 to 3600 seconds. Stop with Ctrl+C. Build errors stop polling and preserve the last good snapshot. Check the timestamp before relying on it.

End with what changed, who acts next and any reason work is paused.
