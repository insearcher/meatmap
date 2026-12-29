# Maintain a document project

This workflow covers existing `meatmap/1` projects with `project.md` and `docs/`. Start a new project as [an OKF base](okf.md) instead.

Keep one set of Markdown originals for the whole project. Views select the same documents by id. Readers request changes through chat. Work locally within the agreed scope. Source addresses are references and grant no permission to fetch data or contact other sessions.

## Start or resume

Run the examples from the skill directory, substituting the approved absolute path for `./cafe`. If the owner asks for this format explicitly, choose an empty dedicated folder. Leave the working folder, existing notes and their history intact. Run this once.

```sh
node scripts/project.mjs init ./cafe --id cafe --title "Cafe" --goal "How can we shorten the lunch queue?"
```

Initialization creates `project.md` and `docs/start.md`. For an existing document project read the marker and run the check directly. A flat header between `---` lines has one `key: JSON-value` per line. The project requires `schema: "meatmap/1"` and `id: "cafe"` for this example, followed by `# Cafe` below the header. Use stable ids matching `[a-z][a-z0-9_-]{0,80}`.

```sh
node scripts/project.mjs check ./cafe --json
```

Exit 2 means there are findings to inspect. Exit 1 means the check failed. Before starting a step or switching to a neighboring task, refresh this check and read the actual assignment, owner, latest report and pending decisions. If another agent owns the work or freshness is unknown, flag it before proceeding there. On handoff keep the task id, record the old and new assignees, source and next action, and preserve authorship of earlier reports.

## Record the work

One coordinator connects assignments, reports and decisions across branches and writes the synthesis. Each worker writes the full Markdown of their own report in the assigned file when authorized. Otherwise they return it to the coordinator to store intact. One writer per file. Preserve qualifications, methods, dissent and sources. A missing original remains a gap until supplied. An editorial summary belongs in a separate `synthesis`.

For a single question, expand the initial topic into a complete article. Preserve the question, evidence, limitations and next step. When the direction changes, explain what prompted it in the document and in the link's `why` field. Distinguish the owner's stated reason from an interpretation. Keep transcripts, private deliberations and credentials out.

Split independent requests from one message into separate tasks sharing the same source. Link each task to its question and each full report to its task. Check every requested outcome before closing the work. The document check reads recorded sources only. It cannot count unrecorded requests, verify a speaker or check the claims in a report.

For example, the timing worker supplies `docs/speed.md`. These source addresses are illustrative.

```md
---
id: "speed"
role: "report"
by: "Timing team"
state: "done"
sources: ["trial/assignment", "trial/times"]
links: [{"from":"start","rel":"answers","why":"We timed service to see whether a shorter menu could reduce the queue."}]
---
# How does menu length affect lunch service time?

The lunch queue led us to ask whether a shorter menu could help. We compared the regular menu with the shorter one during lunch, timing ten orders with each.

Median service time fell from eight minutes to six. The shorter menu saved two minutes per order at the median. We timed service only. We did not measure how long people waited in line.

We recommend a lunch trial to measure the wait directly. Ingredient costs and evening orders are still untested.
```

Each `docs/<id>.md` needs a matching `id`, `role`, `by`, a level-one heading and a nonempty body or an explicit list of materials. Optional `short` and `tiny` labels can shorten a title on the map. Use `sources` for other references available within scope. Give each document a title that [names its subject](labels.md) and makes sense without the chat.

- Use `goal` and `topic` for context. Give each commissioned action a `task` with its owner, expected result and request source.
- Record receipt with its delivery source and exact edition, for example “Received `cafe/speed@a9c65b8a4f96` via `trial/return`.” Record separately who accepted which part, any requested corrections and what remains open. A worker's `done` reports completion. Delivery, Git links and checks cannot establish acceptance. In a reconstruction put a later review in its own report at the correct step. Editing the original assignment would show the outcome too early.
- Use `idea` for a proposal and `question` for a concrete request to the user. Preserve both. Only an explicit choice from the verified human owner gets a separate `decision` with the owner's name, reply source, scope and reviewed inputs. Close the answered question and retain its wording.
- Optional `state` tracks work independently of whether inputs changed. Use `active`, `done`, `me` (user action), `them` (waiting on others), `pause`, `cancel` or `idea`. Explain a pause and how to resume in the body. Preserve completed reports on cancellation.

For example, the owner may accept a working prototype for desktop and defer its design. Keep the report complete. Leave any outstanding mobile test on the task. Record the design question as paused with the owner's condition for reconsideration. An alternative design remains an idea.

## Read a branch without the chat

**On the graph**, give the reader a specific subject or an action with an object. Follow [the naming rules](labels.md). Read the title, `short`, `tiny` and any view overrides next to their neighbors. “Three checks passed” hides both the subject and the scope. “Check storage, recovery and access” tells the reader where to look even if a check fails. Keep a number when it identifies the subject, such as a software version. Let the role and state describe progress.

| Role | Visible label | Keep in the document |
|---|---|---|
| Task | Time ten lunch orders | What would answer the question and who owns it |
| Report | Lunch service time | The two-minute difference, sample size and missing queue data |
| Report | Lunch ingredient costs | Cost comparison and objection to switching menus |
| Synthesis | Lunch menu trade-offs | Both findings, what remains undecided and who can decide |
| Idea | Lunch trial | Conditions for trying it, with no claim that anyone approved it |

**Inside the document**, give enough context to read it directly from a link. Start with the problem or request that made this worth doing. Explain the starting conditions, options considered, method and evidence. State the outcome, limitations, any decision and its rationale, then the consequences or remaining question. Use the parts supported by the record. A narrow question may take one paragraph. Preserve long reports, tables, arguments and original materials in full. An address or a status alone cannot supply that context.

For an existing original with a result in its heading, keep the author's wording and set the card labels in the view. If the original lacks context, put a supported explanation in a linked synthesis or a clearly marked reader edition alongside the intact original. Identify a summary when the source is missing. Never turn an inferred motive into a recorded reason.

Follow the route through the documents.

1. Follow each assignment to its answer. For one report covering several tasks, add one `links` entry with `rel: "answers"` per answered task. Give each a specific `why`. Keep unanswered parts open. Retain `uses` for the exact inputs whose revision matters. A pin alone cannot explain how the report answered the question.
2. Name the trigger for a change in direction in the document and in `links.why`. Write “We checked cost because a faster menu could still cost more” only when supported. If the record gives only the order, use `follows` and explain that the reason is unknown. A connection by itself grants no authority.
3. Keep the choice, alternatives considered and limits of acceptance. A later choice may change one part of an earlier decision. Link it with a specific explanation of what changed and what still applies. Reserve `supersedes` for a decision replaced in full.
4. Stop at the last supported result. Distinguish remaining assignments, paused work and unassigned suggestions. Give the owner and next condition when known. A reader test that nobody has run remains unverified even if the build passed.

For a labels-only comparison, draft overrides in a separate view or preview. Preserve ids, original titles, text, versions, links and historical frames. Use only what was known at that stage. Imagine the result reversing. If the topic is unchanged, the label should still work. A clean project check cannot measure reader comprehension.

## Review a report in isolation

The worker supplies the full report. The coordinator opens the delivered edition as a reader, with the chat and neighboring cards closed. Keep the existing graph and stable IDs during an editorial pass. Preserve cited editions before correcting them.

1. **Read for context.** Can you explain the question, why it mattered, which options were considered, how the author investigated it, what happened, the limits and what followed? Give the evidence behind the conclusion. Separate a proposed test from an observed result. Use the supported parts in natural prose. A short answer can be complete.
2. **Follow the evidence.** Keep the author's report intact, including tables, dissent and caveats. Put any editorial introduction above it and clearly label both. If several articles use the same manual, explain the relevant example in each and point straight to the permitted edition and section. Use an approved stable Markdown link in the article when available. BB opens the article body separately from the graph's Sources menu. Keep the source once and test the route in the intended reader. A neighboring card or an address in metadata alone leaves the reader searching.
3. **Account for gaps.** If the only record is a retelling, identify it in the opening, explain which evidence is missing and keep the result provisional where appropriate. Ask the author to supply missing permitted material within the existing assignment. Leave unavailable originals and untested links explicit. Never infer that a missing original exists or reopen a private source without permission.
4. **Report the outcome.** Distinguish an intact original in the article, a separately accessible source, a summary with missing evidence and an unverified reference. Include the article ID and edition. A graph check, a delivered file and an accepted report answer different questions. Leave the relevant part of a request for full originals open if only a summary arrived.

For example, “The shorter menu saved two minutes” leaves the reader guessing whether customers waited less. A self-contained account could read as follows.

> We wanted to reduce the lunch queue. We compared ten orders from each menu and timed preparation from the cashier's handoff to pickup. Median preparation took eight minutes with the regular menu and six with the shorter one. We never timed the queue before payment. The team proposed measuring that wait at the next lunch service. The menu choice remains open.

Keep the timing report and its original table with that account. If only a colleague's recap survives, label the recap and identify the absent measurements. Never manufacture a table from the two medians.

### Inspect the supplied text

```sh
node scripts/project.mjs reports ./cafe --json
node scripts/project.mjs reports ./cafe --compare speed < permitted-report.md
```

The first command inventories current `report` documents. It counts declared `original` and `summary` texts, headings with materials only (`referenceOnly`) and texts with no declaration (`unclassified`). The material count includes links of all kinds. Read older articles before classifying them. The tool never infers completeness from a title, length, link count or work state.

For each supplied original, compare the complete authorized Markdown, including its heading and tables, against the document that holds it. Use the ID of a topic for a shared manual. Pass the original text through stdin without Meat Map metadata. The command looks for consecutive full lines in the current body, allowing a reader introduction and normalizing UTF-8 BOM, line endings and one final newline. It returns 0 for a match, 2 for missing or changed text, 1 for invalid input. The limit is 512 KiB. It neither follows links nor saves the input. Verify the source edition, permissions and readability separately.

## Describe the source

When known, record how a document was made and what the reader will open. These are independent facts.

- Set `origin` to `recorded` for a contemporary record, `reconstructed` for a later reconstruction or `example` for an illustration.
- Set `textKind` to `original` for the author's full text or `summary` for a retelling. A reconstruction can include an intact original. A report written today can summarize older work. Leave the field absent for a heading with only a link.
- Omit unknown fields. Neither an address nor a successful check establishes authorship, availability or accuracy. Retain the permitted original, state any gaps in the text, and keep inaccessible material out of the map.

Readers built before support for `textKind` can reject the new header. Keep the distinction in prose while a project still uses those tools.

## Open an original

When the user wants a history down to individual prompts, keep one address per prompt, including brief decisions. Split multiple assignments from one message if needed. Attach the reply to its prompt or preserve a separately commissioned report as its own node. Link the original request to the edition it prompted. Never infer a decision from an assistant reply.

Add a single line to the header. In BB's graph-only view, open the Sources menu to see the original materials for the selected document. In HTML the first item appears under the document title. Other items expand on request.

```text
materials: [{"kind":"prompt","label":"Original question","ref":"@thread:thr_example#msg=57"},{"kind":"transcript","label":"Review discussion","ref":"https://example.org/review#t=21"}]
```

Use the real BB message address for a `prompt`, `reply` or `message`. All three also accept HTTPS addresses, as do `meeting`, `transcript`, `document`, `commit` and `link`. Each item needs a short label and a unique address. Use up to 100 items per document. Keep the Markdown report when available. For a message that already contains the full answer, a heading and materials can stand alone. Changing the original or the order of materials changes the basis for dependent work. Changing a label only changes the edition.

The reader stores references in the graph and never imports the conversation or downloads a recording. Opening the link requires access to the original. BB opens a thread at the specified message. Outside BB the address is selectable. Keep private references in the approved private project only. Omit private addresses and access links from shared exports, including their history.

## Cite the exact inputs

```sh
node scripts/project.mjs pin ./cafe speed
node scripts/project.mjs lookup ./cafe cafe/speed@a9c65b8a4f96
```

`pin` prints one JSON object with `id`, `edition` and `basis`. It writes nothing. Resolve pending input reviews before requesting a fresh pin. The address above uses the first 12 hex digits of the timing report's edition with LF endings and a final newline. Use the actual pin for your document. If an edition cannot be resolved uniquely, report the gap. Never substitute today's text. Before acting on an old edition, read the current document too.

The price team can dispute the timing recommendation in its own `docs/price.md`.

```md
---
id: "price"
role: "report"
by: "Price team"
state: "done"
sources: ["trial/costs"]
links: [{"from":"speed","rel":"disputes","why":"Faster service alone does not justify higher ingredient costs.","edition":"a9c65b8a4f962d471e39ebdab23f01e7972431f03f8726c932dbc0e05972322f"}]
---
# Ingredient costs for the two lunch menus

The timing team proposed a lunch trial. To assess the cost of switching, we compared ingredients per lunch under the regular and shorter menus.

Ingredients cost 15% more per lunch with the shorter menu. We oppose replacing the regular menu on service time alone. We have no measure of whether shorter waits would cover the difference.
```

The arrow runs from `speed` to `price`. A context link's optional `edition` identifies the exact report challenged. Add an input to `uses` when a change to it should trigger review. Leave independent work unconnected unless there is evidence for a link.

Run `node scripts/project.mjs pin ./cafe price`. Read both originals and put the two returned JSON objects in the single-line `uses` array of `docs/overview.md` with role `synthesis`. Explain the trade-off and preserve the disagreement.

## Correct a report

Before replacing a cited document, preserve its exact bytes in `editions/<SHA256>.md` under the full old edition hash. Verify any existing archive entry before reusing it. Do this for other editions you need to retrieve too. Even a header change can alter the edition without changing the basis. Recheck the file, inputs and assignment immediately before writing. If a second author edited it or ownership changed, preserve the current text and your draft separately. Pause only the conflicting edit for reconciliation. After an interruption check what landed before retrying.

A correction keeps the id. A new interpretation gets its own document. For `missing`, locate the exact edition before continuing. For `blocked`, resolve the upstream issue first. For `review`, compare the old and new grounds. Keep prior pins until the responsible author reviews the change. For an affected decision show the prior choice and changed evidence in chat. Wait for the owner's explicit reply before updating its basis. If the choice changes, preserve the earlier decision and record a new one.

## Views and stages

Follow the [reading direction rules](principles.md) at every width. Use the shared layout for each selection of visible groups. Preserve every dependency when grouping documents.

Apply changes to the common structure only after the user chooses them. Keep the full articles in `docs/`. Optional `views/main.md` and other `views/<id>.md` use exact ids. Each group needs a synthesis and at least two members. For example, after creating the overview, a main view can group the reports.

```md
---
id: "main"
order: ["start","speed","price","overview"]
initial: "start"
labels: {"speed":{"short":"Lunch service time","tiny":"Lunch timing"},"price":{"short":"Lunch ingredient costs","tiny":"Food costs"}}
groups: [{"id":"overview","members":["speed","price"]}]
---
# Cafe menu
```

If the first card links to most of the groups with `section`, the map is always open as a whole. It opens as a **Star**, with each group as a branch and its articles as dots along it. In the header, **Stories** shows each group as a panel around its articles, and **Tree** puts them below its card. Any other grouped map opens on **Overview**, one card for each group. Click a group to reveal its steps. **Details** shows the full map. Keep existing `startFolded` metadata intact in old projects. This reader ignores that legacy hint. Omit it from new views. Zoom normally scales the current graph without changing labels or groups.

Link to another article of the same map as `[its title](#article/ID/)`, or `#article/ID/?section=heading-words` for a heading. The reader opens it in place and **Back** returns. An address that is not on the map stays plain text.

On a map that opens on **Overview** readers can turn on **Semantic zoom** from the menu. This starts on the overview. Zooming into a group keeps its first visible step under the pointer and leaves neighboring groups alone. Zoom out to return to the last manually chosen view. Switching the option off restores the full graph. The choice is local to the open reader.

To split a topic after approval, preserve the original and link new articles to it. To combine several topics, keep each original and cite the exact inputs in a synthesis. Grouping affects only the view. Keep objections accessible and identify the author of the overview.

Without events the project shows the current state. For a reconstruction give documents a numeric `step` starting at 1 (the default). Number stage files consecutively from `events/01.md`. Give each a matching numeric `step`, `focus` set to a document id available at that step, `origin: "reconstructed"` and a `# Stage title`. Never cite later work in an earlier stage. A reconstructed stage limits which documents appear. It shows their current wording. Use Git snapshots to show what the files said at a specific commit.

After a meaningful result, run `check`, inspect findings and refresh the snapshot. If the owner acts next, show the verified map once at the end of the turn. Use the on-demand commands below for new private projects in BB. Preserve the mode of existing snapshots. Use `--history N` (1–30) on make only for requested private Git history. Leave `audit`, `review` and `--topics` to flat notes. In a source checkout use `node map.mjs` for `init`, `check`, `pin`, `lookup`, `render` and `bb`.

### Reading paths

When asked to suggest questions, run `node scripts/project.mjs questions FOLDER --json`. To focus on one outcome, add `--around ARTICLE_ID`. The offline preview finds linked checks, separate decisions behind shared work and summaries with several inputs. It returns up to eight suggestions by default. Use `--limit 1` through `--limit 32` to adjust the selection.

Read the relevant permitted articles and the `evidence` links. Use the reader's language. Name the action, object and condition that distinguish each question. Keep report delivery separate from applying a change. A repeated title can conceal two different checks. Where the source is missing, old or ambiguous, explain the gap under `review`. Do not fill it from chronology.

To try clearer wording, pass the same command `--wording` with the preview's `digest` and `labels` on standard input. Each label has only the proposed `id`, a question in `title` (up to 200 characters) and a distinct `tag` (up to 32). Use the same scope. The helper checks the edition and fixes membership to the evidence. Check each label against its sources yourself. Rerun after project edits. Both commands are read-only.

An article can appear in several reading paths while keeping a single place in the main hierarchy. After the owner chooses the selections, put a single optional `paths` line in the header of `views/main.md`. Each entry has a unique ID, a title, a short tag, an optional description in `desc` and 2 to 1,000 distinct document IDs. Keep at most 32 paths.

```text
paths: [{"id":"evidence","title":"What did we check?","tag":"Checks","members":["speed","overview"]},{"id":"cost","title":"What can we afford?","tag":"Costs","members":["price","overview"]}]
```

The menu shows a path only when every member is available. Selecting a question highlights matches in place and preserves the current article and camera. Folded groups show a count of matching articles. Clear the highlight to continue on the same map. Membership never implies a dependency or updates an article.

### Group a large map

Reuse an existing `synthesis` as each group's cover. Leave branches without one expanded. Edit only `views/` for grouping and labels. Keep approved headings, report text, ids and pins intact.

Extend the cafe example with existing documents. The report “Field notes” (`record`) says the pickup code OKF was called twice for one order. A second synthesis (`trial`) pins `record` and `overview` because repeat calls could offset the time saved. The owner's decision (`choice`) pins `trial` and calls for measuring delays before switching menus. Keep that decision visible outside the group.

In `views/main.md`, list the whole branch under `trial`, including the inner overview and its members.

```md
---
id: "main"
order: ["start","speed","price","overview","record","trial","choice"]
initial: "start"
labels: {"record":{"short":"Pickup code test","tiny":"Pickup code"}}
groups: [{"id":"trial","members":["overview","speed","price","record"]}]
---
# Cafe project
```

In `views/trial.md`, match the filename and view id to the outer cover. Include exactly that cover and its members. Leave `trial` visible and group the next level. Repeat any card labels needed in this view.

```md
---
id: "trial"
order: ["trial","overview","speed","price","record"]
initial: "trial"
labels: {"record":{"short":"Pickup code test","tiny":"Pickup code"}}
groups: [{"id":"overview","members":["speed","price"]}]
---
# Lunch trial
```

Repeat for deeper levels. Keep groups disjoint within each view. A view with extra or missing articles stays separate even if `check` passes. Without a matching view, a group opens with its own article and members. In **Map contents**, expand the list with the chevron or select a group name to fit that level. Entry and exit points are navigation aids.

1. Run `node scripts/project.mjs check ./cafe --json` before and after. Confirm identical document ids and revisions. Refresh the snapshot. In **Overview**, open `trial`, then `overview`. Verify both reports and the objection. Return to the top level and choose **Details** to see all documents.
2. Check both orientations on phone and desktop. For each fold and reopening, count each link in scope once, either inside a group or on a connector that may carry multiple links. Check external dependencies at the parent level. Folding `speed` into `trial` while leaving `overview` outside creates the cycle `trial → overview → trial`. If a dependency vanishes, reverses or forms a cycle, keep the last valid view and revise membership.
3. Try a one-minute lookup without chat. Search **Map contents** for `OKF`, present only in the report body. Open “Field notes” and distinguish the observation from the decision. Follow **Links for this topic** from `choice` through `trial` to the pinned `record` edition. On-demand body search requires host support. If search is limited to titles, labels and numbers, flag the gap and try “Pickup code” to check the reading path separately.

## On-demand reading

```sh
node scripts/make.mjs ./cafe --name cafe --lazy
bb meatmap show --name cafe --lazy
```

The builder reads the selected sources once per build. The BB viewer starts with a JSON graph including titles, source references, link explanations and stage labels. Zooming and browsing the graph require no Markdown bodies. The project panel opens a selected article alongside the graph and highlights its recorded inputs. The summary uses visible titles, open work and input review states. Use **Open file in BB** for the saved Markdown. Saved snapshot tabs use BB's native preview when available. The reader checks the project, snapshot, id, revision and content digest before opening it. An outdated selection needs a refresh. Preserve missing editions as gaps.

The 5 MiB limit applies to the index. Each generated body is limited to 512 KiB. Files in `reports/meatmap-cafe.articles/` may outlive their index entries. The active index controls access through the reader. Keep these private files out of the source project, Git backup and exports. The original documents and edition hashes remain authoritative. For offline reading omit `--lazy`. Portable HTML includes all selected texts and shares identical bodies across snapshots.

## Git boundaries

With permission to check local project commits, pass the same `--git FILE` to `project.mjs check` and `make.mjs`. The [configuration](session.md#project-commits) uses document IDs in this mode. For a requested foreground refresh, add `--watch SECONDS` to `make.mjs`. Run `bb meatmap show` with the same name to refresh a matching snapshot tab. The project tab checks its own folder automatically.

`init` creates project files only. Follow the project's own process for Git setup. Document editing, automatic commits, pushes and public sharing are separate permissions. For a personal private repository, require initial authorization outside the map for the specific repository, branch, actions and push destination. Reuse it within scope only after a meaningful stage. Shared repositories follow their own rules.

Verify the owner, repository, branch, HEAD and pending changes before committing. Include only reviewed project files. If the branch moved, unrelated staged work would be included or the destination changed, stop that Git action and reconcile. Never force a push. Report local-only work and any uncertain push result. No automatic network access follows from opening, checking or rendering a project.

### Save and recover a dedicated private project

The agent runs Git under the existing authorization. No hook or background service runs. A meaningful stage can be a delivered report, a reviewed correction, a decision, a pause or a handoff. Preserve an unfinished task as unfinished.

1. Check the project and run `node scripts/project.mjs manifest ./cafe --json`. Review the listed Markdown files and their contents, including old editions. Keep the digest outside the source tree. Never stage the whole directory or add an HTML export, local Git configuration or transcripts.
2. Verify the destination is still private and authorized. Start from the last confirmed remote tip with a clean index. Stage only the approved paths. Inspect the staged tree, including deletions. Commit with one reviewed parent (or no parent at initial setup). Check that its parent matches the previous tip.
3. Before pushing run `node scripts/project.mjs manifest ./cafe --commit FULL_SHA --expect DIGEST`. This checks the local HEAD and every tracked file in a dedicated repository. If anything differs, reconcile before pushing. Use a normal non-forced push of that exact commit to the approved branch. Confirm the remote tip matches it. If the result is uncertain, check the tip before retrying. Do not duplicate an unchanged commit.
4. On handoff give the project, branch, confirmed commit and digest or local-only state, open tasks, owners, accepted editions and next action. Recheck ownership and permissions before continuing. In an authorized fresh checkout verify the digest and commit again. Run `check`, look up a cited old edition and rebuild the reader. Verify the intended history separately. The manifest covers one tree. It cannot establish remote access, privacy, earlier history or human acceptance.

For a shared repository or a project in a subfolder, use the manifest without `--commit` to compare source digests. Follow the repository's own review and merge process. A project commit check with `--git` is separate from backing up the map.
