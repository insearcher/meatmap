---
name: meatmap
description: Show, initialize or maintain a Meat Map from project documents, session notes or a chosen BB message. Use for explicit Meat Map requests and when resuming work on an assigned map.
---

# Meat Map

Help the reader recover the goal, progress, open questions and next action in a minute. The map is read-only. The user assigns work, requests changes and makes decisions in chat. The author of each report owns its facts and conclusions.

## Every map, including prototypes and exports

Follow the [reading direction rules](references/principles.md). Keep the shared left-to-right layout in snapshots. The reader follows the window shape, stacking four or more cards of one rank in a column in a tall panel and in a row in a wide one, and offers both directions beside zoom. Never wrap a chain into a grid. A base with an index and topics is drawn as branches instead, where every level means "part of". After each fold or expansion, verify that every arrow advances in the selected direction, the directed graph is acyclic and dependencies survive. Keep the last valid view if a check fails.

## Project tab and initialization

For an **Initialize Meat Map** or **Connect Meat Map** request, or when a code project has a `.meatmap` file, follow [the project connection workflow](references/project.md). Check for a local connection even when the file is absent. Use one map per project. The fixed tab refreshes automatically. It shows the last commit of an OKF base and the working files of a `meatmap/1` project. A marker grants no permissions.

For an existing project, offer to start today or [reconstruct a branch from a BB message](references/reconstruction.md). Read that workflow for an explicit history import or update. Confirm scope before reading, trace handoffs backwards, then check the history forwards for changes. Preserve open decisions. A request to view a snapshot or open a source never starts an import.

For ongoing work, read the current assignment and author before starting. On a shared project that uses pull requests, [follow the change through review](references/project.md#work-through-a-pull-request). Distinguish the version visible in the tab from a proposed change, a merge and a decision to accept the result.

## Show a map

- Direct the reader to **Meat Map** in the thread side panel. It follows the connected project. Keep the reply in plain text. Never embed a map, a widget or an inline viewer in chat.
- If the reader asks for a saved snapshot, use `bb meatmap show` with its original `--name` and `--lazy` flags to check it. This refreshes matching open snapshot tabs. It leaves the connected project alone.
- Keep the JSON index and Markdown bodies in this thread. Reading a snapshot needs no source edits, transcript scan or rebuild. Keep separate projects on separate maps.

## Maintain the agreed map

One coordinator maintains the shared graph and snapshot for the main session and its branches. Workers return their complete Markdown reports or write their assigned documents when authorized. Reuse the approved folder, snapshot name and permissions. Choose the workflow from the source folder.

- **OKF base.** Read [the base workflow](references/okf.md) for every new project and whenever the folder has a `map.json` descriptor. Use `scripts/okf.py`. Each step is an event under a topic, and the topics fold on the map. Ask the owner for the goals when you start a base. After that change them only on the owner's direct request, through the `meatmap-goals` skill.
- **Project documents.** Read [the document workflow](references/documents.md) when `project.md` declares `schema: "meatmap/1"` or for an exact document edition lookup. Use `scripts/project.mjs`. Stop edits if the declared schema is invalid or unsupported.
- **Flat session notes.** Read [the session workflow](references/session.md) for existing notes, note reviews, audits and [project commit checks](references/session.md#project-commits). An ordinary note named `project.md` without a schema still belongs here. Keep one writer for the shared notes folder. Use `scripts/notes.mjs` and keep new private session notes in thread storage.

Before each step and before moving to a neighboring task, check the latest sources, assignment and current owner. If work is taken or its status is unclear, tell the user before starting parallel work there. A map gives no permission to start new tasks, delegate, contact other sessions, publish or clean up.

Keep the assignment, original report, receipt, acceptance and human choice distinct. Recording a report requires no independent fact-check. Verify the actual sender and scope of an explicit reply. A worker's return can appear in the user lane. Apply agreed changes without asking again. Bring new choices about shared structure to the user before changing it.

Write the graph as a table of contents that goes from the general to the concrete, such as “Monitoring › System load › Beszel”. Name the subject of each card in a short noun phrase, or the action for a task. This applies to reports and decisions too. Put questions, stories, findings and verdicts in the document. Follow [the naming rules](references/labels.md) for every new card and whenever someone asks for clearer names. Read the labels as paths from the first card. Can someone say what each card covers without opening it?

Open each changed document on its own. Explain what prompted the work, what the author tried or compared, what they found and how that affected the next step. Include the reasons, scope and alternatives for a recorded decision. Mark gaps and distinguish sequence from cause. Follow the [worked example](references/documents.md#read-a-branch-without-the-chat) for existing headings and short labels.

Before handing off a document project, [review each changed report in isolation](references/documents.md#review-a-report-in-isolation). Preserve the full report and its tables. Run `node scripts/project.mjs reports FOLDER` to distinguish declared originals, summaries, references and unclassified reports. Check the actual reading path from the article to its source. State which originals you compared, which you could only link and what remains missing. Record acceptance separately.

For a document linked to a prompt, reply, meeting or other original, follow [Open an original](references/documents.md#open-an-original). Preserve the exact message or time reference for that edition. Keep private links out of shared projects.

An OKF base takes its topics from the pages. In a `meatmap/1` project, [group existing articles in views](references/documents.md#group-a-large-map) once the map no longer fits on one screen. Keep approved originals intact. A map whose first card lists the topics is always open as a whole. Any other grouped map opens on **Overview** with semantic zoom off. Readers can choose **Details** for every document or opt into **Semantic zoom** from the menu.

## Build locally

Resolve `<skill-dir>` to the directory containing this file. Replace `./work` with the approved folder. The bundled scripts need Node.js 22+ and no package install.

```sh
node "<skill-dir>/scripts/make.mjs" ./work
bb meatmap show
```

Use the same optional `--name` for make and show. After a meaningful result such as a report, correction or decision, check links and editions and refresh the agreed snapshot. The connected tab refreshes separately. Explain what changed and what needs their attention. Flag any stale snapshot or missing evidence.

For private `meatmap/1` projects in BB, use `--lazy` on both make and show. This keeps the graph in the side panel and opens each selected Markdown edition in BB's file preview. Preserve the existing mode when refreshing a named map. See [on-demand reading](references/documents.md#on-demand-reading) for storage and privacy.

Checking commits grants no permission to commit or push. For authorized document backups and handoffs, follow [save and recover](references/documents.md#save-and-recover-a-dedicated-private-project). For agreed local commit checks, pass the same `--git FILE` to check and make. Use `--watch SECONDS` only for requested foreground refreshes. It updates the saved file. Run show again to refresh an open snapshot tab.

The BB renderer reads one snapshot up to 5 MiB. HTML embeds all included text and source addresses. Keep transcripts, credentials, command logs and hidden reasoning out. Keep private materials outside distributable projects. Only use `--history` for an explicitly intended private history. It can include deleted material. Sharing requires a separate approved reader export and request. Never upload a personal snapshot.
