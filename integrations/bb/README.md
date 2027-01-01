# Meat Map for BB

**Agents scale. Meat doesn't.**

This [BB](https://github.com/get-bb/bb) plugin puts [Meat Map](https://github.com/insearcher/meatmap) beside the conversation. Read a graph of the work in the thread panel, inspect its Markdown results and follow a source back to a BB message. The map is read-only. The agent maintains it in response to your decisions.

It uses the same reader as the offline HTML maps and adds a live project tab, the original BB messages and agent skills for keeping the map up to date. The plugin is an alpha that we use on our own projects.

## Install

The plugin needs BB 0.50.1 or 0.52 and later. BB asks you to confirm, then downloads this folder from GitHub and builds it.

```sh
bb plugin install git:https://github.com/insearcher/meatmap.git@main --subdirectory integrations/bb
bb plugin source meatmap
```

The second command shows the installed commit. To stay on one release, replace `main` with its [tag](https://github.com/insearcher/meatmap/releases), such as `v0.4.0-alpha.37`. The reader and the plugin share one version. Plugins run with the access of your BB host, so read the source before you confirm.

## Open a map

Open the fixed **Meat Map** tab in the thread panel. Use the left button to browse the contents and the right button to read the summary or return to an article. Each panel slides in beside the map. In windows at least 1040 pixels wide, both can stay open. Press **Esc** to close the active panel.

**Initialize Meat Map** asks the agent in the current thread for a plan. A new project becomes [a base of OKF pages](skills/meatmap/references/okf.md) with topics that fold on the map, and the agent asks for the goals. **Connect Meat Map** requests help with an existing link. Neither action runs setup commands directly.

After checking the [project link, local checkout and permissions](skills/meatmap/references/project.md), an agent connects the shared map from the project thread.

Cards are named [from the general to the concrete](skills/meatmap/references/labels.md), such as “Monitoring › System load › Beszel”. To see the names of a base as a tree, run `python3 -IB scripts/okf.py labels FOLDER` from the skill directory. For clearer names on an existing map, ask the agent to rename its cards. It proposes a table and changes the pages after your consent.

```sh
bb meatmap connect --folder /work/cafe-memory
```

To leave a folder without a marker untouched, use an approved connection scoped to this host, BB project and code folder. All threads in that scope share the map. A marker or existing connection blocks local setup.

```sh
bb meatmap connect --local --folder /work/cafe-memory --repository https://github.com/example/cafe-memory --branch main
```

For an approved standalone export, add `--standalone` to the local command. This mode reads only the document graph in `docs/index.html` at the local branch's HEAD. Rebuild and commit the export to update it. It ignores uncommitted edits and cannot be combined with `--history`. The plugin uses its own reader and never runs scripts from the export.

For a repository of [OKF](https://github.com/insearcher/meatmap/blob/main/okf/README.md) pages, add `--okf` instead. New projects use this form. The host converts the pages named in `map.json` at the local branch's HEAD, so the repository needs no exported map. This mode needs Python 3 with PyYAML on the machine that holds the checkout. The host uses the first `python3` on its PATH that has PyYAML. Articles show their pictures and open the other files they link to. The host copies those files from the same commit into the connecting thread's storage, up to 10 MB each and 64 MB per map. Hidden files, symlinks and files that no page links to stay in the repository. BB opens text files in an editor, but a saved change stays in the copy. The map restores the committed text on its next check and leaves the edit next to it as `edited-…`.

For an existing project, the agent can [reconstruct one task from a chosen BB message](skills/meatmap/references/reconstruction.md) within an agreed scope. The helper records a starting reference with `init --message` and finds current citations and adjacent links with `trace`. Reading the relevant conversations is a separate agent action.

The visible tab checks for local edits every four seconds. The host reads only the approved project and builds an on-demand index in the connecting thread. Choose **Where we left off** in the header to show or hide a summary. Select an entry or a card to highlight its recorded inputs and read the article alongside the map. **Open file in BB** opens the verified Markdown in the native preview. Use **Full map** to fit it on screen. A base with an index and topics opens as a **Star**, with the project in the middle and its topics in every direction. Choose **Stories** in the header for a panel per topic with its articles in the order they led to one another, or **Tree** to see the same base by its contents. A map without an index opens near the current topic. A tall panel then stacks four or more cards of one level in a column and a wide one puts them in a row. Links between articles open in the panel and **Back** returns.

The tab opens on the last map saved in this browser and replaces it in place if there is a newer one. The word **Updating…** beside the title means that the check is still running. If the project folder is unavailable, the map stays with the time when it was saved. The browser keeps the index of eight recent project folders, with titles, states and links but without article text. Any other answer about the project, such as a removed connection, deletes the saved copy. The first visit in a browser waits for the host.

Disconnect with `bb meatmap disconnect` to forget the binding while keeping existing files.

The fixed **Meat Map** tab is the entry point. The plugin keeps the graph out of chat. Existing snapshot tabs remain readable.

## Keep the goals in view

If the repository records goals, a target button stays in the top right corner of the map. It opens the long-term goal, the current goals with their state from the latest check, the work outside them and the check itself. Select a goal to highlight its articles and use the arrows to go through them. In a narrow tab the arrows move the map without opening the text.

**Turning points** lists the decisions, the turns and the places where work got stuck, in time order. The same short marks hang under their cards. A folded topic shows its latest mark and counts the others.

The owner sets the goals on one page. To change them, ask an agent directly and it follows the [goal skill](skills/meatmap-goals/SKILL.md). It records what the goal was before. An agent leaves the goals alone during other work.

An agent follows the [course check skill](skills/meatmap-course/SKILL.md) to place recent pages under a goal or outside them and to report what moved, what stalled and where the work turned. It also writes the marks. The converter reads both from the `x-goals` and `x-course` fields.

## Return to a decision

The project tab uses titles, work states and recorded input checks from the visible stage. The map author sets the initial focus. Selecting a result highlights the evidence and work that led to it. Sequence and context alone do not count as evidence. The graph retains its other branches. Use **Summary** to go back, or **Clear highlight** to clear the path.

When a decision cites an older article, the reader distinguishes it from the current edition. It can open the cited text only if that exact edition is available in an included earlier snapshot or an explicitly bound OKF snapshot. A gap stays visible when the source is missing. The panel loads article text on demand. In narrow tabs opening the contents closes the reading panel. Use the right button to return to the same article.

## BB appearance

The plugin uses the compact [BB shared UI](https://github.com/get-bb/bb/tree/desktop-v0.50.1/packages/shared-ui/src/components/ui) button and empty-state recipes with BB's icon component. The adapted source is in `ui.tsx` under the [BB license](BB-UI-LICENSE.txt).

The graph runs in a sandbox. Its private presentation channel receives an explicit list of theme properties, color scheme and pointer mode. Changing themes preserves the selected version, zoom and open document. Keep map data and navigation off this channel.

The plugin and the offline reader share the graph, article and control code in the repository's `src/` folder. `src/bb/` adds the parts that only work inside BB. The build embeds two Inter subsets in both readers. Saved snapshots work without BB. The system version picker supports keyboard and touch navigation.

Check short and long labels in the project toolbar, menu and version picker in both themes. An outer ring highlights the selected card. Color, text and an icon identify work in progress, completion, open questions, reviews and pauses. The bottom row opens available sources and directed links. A separate warning flags inputs that need review. A document without a recorded status has no status icon.

## Connect your own notes

Run these commands from the agent's shell in a host-backed BB thread. The bundled skill's script needs Node.js 22+ and no packages. Replace `<skill-dir>` with the folder that contains the skill's `SKILL.md`.

```sh
node "<skill-dir>/scripts/make.mjs" ./notes
bb meatmap show
```

The first command writes `reports/meatmap.html` in thread storage. The second validates the file, prints its path and refreshes matching open snapshot tabs. The project tab keeps following the connected folder. Both commands accept `--name release` for `reports/meatmap-release.html`. Use stable names for current maps and separate names for historical snapshots. The saved HTML also opens in a browser.

## Read full reports

From the skill directory, run `node scripts/project.mjs reports FOLDER` to list the kinds of text the authors declared. Use `node scripts/project.mjs reports FOLDER --compare ID < original.md` to check a permitted original against the selected article. See [report review](skills/meatmap/references/documents.md#review-a-report-in-isolation) for the reading test and [shared projects](skills/meatmap/references/project.md#work-through-a-pull-request) for the review workflow.

Select an arrow on a document map to inspect the connections it represents, including the recorded reasons and exact input editions. A document can identify both how the account was prepared and whether you are reading the original text or a summary. For older readers, follow the [compatibility notes](skills/meatmap/references/documents.md#describe-the-source) before using `textKind`.

Use [named materials](skills/meatmap/references/documents.md#open-an-original) to open the original request, response or external reference from a document. A base with an index and topics is always open as a whole. Each row of large cards is a level of the contents, and the articles of a topic hang below it. A line to the right starts a side step and a line straight down leads to the next step. From afar an article is a strip in the color of its state. Closer up it shows its name and then the full card. Press a small card to come closer and a readable one to open the article. **Full map** returns to the whole. Point at a card, reach it with the Tab key or select it to see its links to other branches. The project panel hangs a long list in several strands when the window has room for them. A map with folded groups and no index opens on **Overview**. Click a group to reveal its steps or choose **Details** for every document. A map without topics opens in full. Zooming preserves the nodes and their labels. For automatic grouping, enable **Semantic zoom** in the menu. This opens the overview. Pinch or use Ctrl + wheel over a topic to reveal its first step under the pointer. The **+** button targets the card nearest the center. Zoom out to return to the last view you chose by hand. Select **Details** or switch off **Semantic zoom** for the full map.

The [document workflow](skills/meatmap/references/documents.md) covers older projects with `project.md` and `docs/start.md`. Agents add full reports and preserve the original question. HTML snapshots keep their embedded reader below the graph. The menu offers sources, optional views and distinct histories for Git snapshots and reconstructed stages. Verify a handoff with `node scripts/project.mjs manifest FOLDER --json` from the skill directory. Existing flat notes require no migration.

For private on-demand reading, use the generator and plugin from the same build.

```sh
node "<skill-dir>/scripts/make.mjs" ./cafe --name cafe --lazy
bb meatmap show --name cafe --lazy
```

The first request reads only `reports/meatmap-cafe.json`. Graph navigation and title search work without article reads. Select a document to open the saved Markdown file in BB's built-in preview while the graph stays in the side panel. The plugin checks the current index, exact edition and file digest before passing a thread-relative file target to BB. The file lives under `reports/meatmap-cafe.articles/`. BB uses the configured Markdown opener. If a refresh removed an edition, refresh the graph to choose an available one. A missing file never selects a different document.

The generator reads the selected Markdown sources at build time. Keep the index and generated bodies private. Rebuilding can leave unused bodies in the report folder. A narrower index excludes those bodies from the reader. Deleting a reference does not erase previously saved files. Use the original Markdown project for backups.

## Maintain a session

The coordinator keeps one folder per main session. Each branch returns a Markdown report the coordinator can connect to its assignment. Correcting a result keeps its id. A separate task gets its own id. The working agent owns the report's content. The [agent workflow](skills/meatmap/references/session.md) covers handoffs, human decisions and changes to dependencies.

When several steps are in progress, use **Open “In progress”** in the automatic summary to open the same steps the counter includes. A single overall goal stays on the map. A pending question still takes priority.

The skill bundles optional tools for checking links and versions. Run them from the skill directory, with an absolute path to the project's notes.

```sh
node scripts/notes.mjs check "$NOTES" --json
node scripts/notes.mjs audit "$NOTES" --json < "$INPUTS"
node scripts/make.mjs "$NOTES" --audit "$INPUTS"
bb meatmap show
```

The [agent workflow](skills/meatmap/references/session.md#project-commits) covers optional local project links with `--git` and foreground file refresh with `--watch`. A separate snapshot panel refreshes on `bb meatmap show`.

`$INPUTS` is an optional, independent file with one message address per line. Without it skip the audit and omit `--audit`. Check and audit return 2 for findings and 1 for an error. Read the affected reports before recording a review with `node scripts/notes.mjs review "$NOTES" ID --expect TICKET`. This updates the input versions in one note. A decision needs a new, explicit reply and its address in `--evidence`. The user decides in chat.

Open **Map contents** to search the current snapshot and reading step. In an on-demand map, the storage host checks the indexed articles after you pause typing and sends back only matching document IDs. An unavailable or outdated index leaves title, caption and number search available. Open a result to read the verified edition in BB.

The snapshot builder reads the current files by default. For an explicitly requested private timeline in Git, add `--history 6`. The snapshot may then contain removed notes. Keep private maps and any historical versions inside BB.

## Scope

The host resolves the current thread's storage. The reader accepts v2 notes, v3 documents and v4 document histories or indexes. Each HTML snapshot or JSON index must fit within 5 MiB. An on-demand article can hold up to 512 KiB. A built-in viewer draws the graph in an isolated frame. A click on a source can open its BB message. The renderer does not execute scripts from the report. Project discovery uses a BB host worker and local Git. It never reads transcripts or contacts GitHub.

## Work on the plugin

This directory is a separate package with SDK 0.6.255. Use Node.js 22 or later.

```sh
npm install --ignore-scripts
npm run typecheck
npm test
bb plugin types --check
bb plugin build
```

`assets/`, `skills/meatmap/scripts/shared/`, `skills/meatmap/scripts/viewer.html` and the two goal skills are generated. BB installs this folder on its own, so they are committed. Edit the sources in the rest of the repository and [rebuild the readers](https://github.com/insearcher/meatmap/blob/main/CONTRIBUTING.md#rebuild-the-reader) from its root.

After reviewing a local build, install it from this directory with `bb plugin install .`.

The UI and agent-facing instructions use English. [MIT](LICENSE) covers the plugin code. Each reader page carries the notices for its packages. The bundled [Zod](ZOD-LICENSE.txt) and [BB shared UI](BB-UI-LICENSE.txt) keep their own licenses. The Meat Map mark follows the [distribution terms](https://github.com/insearcher/meatmap/blob/main/NOTICE.md).
