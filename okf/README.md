# Build an offline map from OKF

Run these commands from the root of a standalone Meat Map distribution. Keep `map.mjs`, `viewer.html`, the renderer modules and this `okf/` directory together. You need Node.js 22+ and Python 3.10+ with PyYAML available in isolated mode.

```sh
node --version
python3 -IB -c 'import yaml; print(yaml.__version__)'
python3 -IB okf/build.py okf/examples/workshop --map ./map.mjs -o demo
```

Open `demo/index.html` directly. Follow the print queue to a question about checking a part. Change **12 minutes** in `okf/examples/workshop/wiki/check.md` and rerun the build command. An identical run prints `"changed": false` and leaves file times intact.

Choose a new output directory outside your input. Its parent must already exist. Keep `report.json` there for updates. It records input identities, page digests, warnings, graph checks and output hashes. The builder stops if the directory is unrelated to the build or the output files have changed.

Allow only one writer at a time. Use a descriptor, renderer and output directory you trust. Reports help detect accidental changes. They cannot authenticate files. If the process crashes while replacing the folder, you may need to recover from the staging directory.

## Bring a wiki

Pass the builder a local directory, its `index.md` or the repository folder. It looks for `index.md` at the root, in `wiki/`, `map/` or `library/map/`. If several locations match, choose the root with `--root wiki`. Add `--project` to keep ordinary `meatmap/1` files.

```sh
python3 -IB okf/build.py okf/examples/workshop/wiki/index.md --map ./map.mjs --project -o editable
node map.mjs check editable/project
node map.mjs render editable/project copy.html
```

This reader supports a subset of OKF 0.3. Write UTF-8 Markdown with YAML front matter. Set `okf_version: "0.3"` on the index and use inline links such as `[Queue](queue.md)`. The first heading on a page supplies its display title.

The builder includes all Markdown under the selected root, even unlisted pages. By default, it skips hidden entries and `log.md`. It rejects local symlinks.

The index sets the order. Unless you specify a parent, each page belongs to its nearest enclosing index. Repeated links and fragments do not create duplicate cards. Ordinary links do not establish dependencies. In the finished map, a link to another page of the same source opens that article. Check the report for unresolved links. The builder does not copy local attachments.

Optional profile fields include `x-id`, `x-nsz-parent` (an unambiguous ID or relative Markdown path) and `x-nsz-short`.

To point a `type: Wiki` card to a repository you've explicitly selected, supply `x-nsz-repository`, `x-nsz-root` and a matching inline GitHub index link. The builder binds a link using `main` to the selected commit. The build stops if a fixed index revision or `x-nsz-commit` conflicts with that commit. These fields are extensions. Use a separate validator for full OKF conformance.

## Keep a decision connected

The contents tell you where a report lives. A separate relationship tells the next agent why you used it. Two findings support one conclusion in [Meat Map History](https://github.com/insearcher/meatmap-history/blob/main/story.json). In the JSON descriptor, list incoming links on the page they lead to. If both article IDs exist, put this entry inside `pages`.

```json
{
  "story/team-checks.md": {
    "links": [
      {"from": "access", "rel": "supports", "why": "The reports opened on the connected copy."},
      {"from": "installed", "rel": "supports", "why": "The installation still had the earlier instructions."}
    ]
  }
}
```

Use stable article IDs in `from` and give a reason for each relationship. Choose `supports` for evidence and `follows` for a later step. The converter rejects missing inputs, self-links, repeated links with the same input and relation, and cycles in this chain. Ordinary Markdown links are for navigation.

The optional page fields `origin`, `state` and `textKind` follow the native article format. For example, mark a finished summary of a reconstructed check with `"origin": "reconstructed"`, `"state": "done"` and `"textKind": "summary"`. Completion applies only to the check described.

### Record it on the page

You can keep the same information in the wiki, without a descriptor. These optional fields are Meat Map extensions to OKF. Put them on the page that relies on the evidence.

```yaml
type: decision
x-id: interval
x-editor: Night shift
x-work-state: done
x-evidence:
  - target: notes/trial
    role: answers
    reason: The trial measured the interval.
x-materials:
  - kind: document
    label: Measurements
    ref: https://example.org/data.csv
```

| Field | What the map shows |
| --- | --- |
| `type` | `goal`, `question`, `task`, `idea`, `report`, `decision`, `synthesis` or `topic`. Other types become topics. |
| `x-editor` | The author on the card. Without it, the card names the repository or local source. |
| `x-work-state` | `active`, `pause`, `cancel`, `done`, `me`, `them` or `idea`. |
| `x-evidence` | An arrow from `target`, a path from the wiki root with or without `.md`. Choose `input`, `answers`, `follows`, `reviews`, `supports`, `opposes` or `disputes` as the `role` and give a `reason`. |
| `x-materials` | Links to originals. The build copies HTTPS addresses as written, even if the site is private. It leaves out any other address with its label and shows how many originals were left out. The build never edits the text. If the text repeats such an address, the report warns and the HTML still contains it. |
| `x-origin`, `x-textkind` | The same values as `origin` and `textKind` above. |
| `x-uses` | Used pages by `id`, with the `edition` and `basis` seen at the time. The report warns if both differ from the `x-record-sha256` and `x-basis` now on that page. |

A page gets no section link if some of its evidence comes from the same section. The contents are the exception. The index always links to its topics, and so does an area, a `synthesis` page that holds other topics. The index still sets its place in the reading order. A parent set in the descriptor always keeps its link. The build stops on a missing target, an unknown role or state, and a cycle. A descriptor overrides the state, origin and text kind on the page.

### Keep the goals in view

A target button in the corner of the map opens the owner's goals. Select one to highlight the articles that moved it and step through them. **Turning points** lists the marks in time order, and the same marks hang under their cards. Two optional fields hold the data.

`x-goals` belongs on one page, usually of type `goal`. Change it only when the owner asks. The [goal instructions](../skills/meatmap-goals/SKILL.md) tell an agent how to do that and keep the earlier wording.

```yaml
x-goals:
  title: Anyone can print a spare part at home
  current:
    - id: speed
      label: Faster print
      title: A part prints in under an hour
      done: Ten parts in a row print in under an hour
      from: events/2026-03-01-goals
```

`x-course` belongs on a report that checks the work against these goals. It places pages and records what happened, so nobody has to edit a finished page.

```yaml
x-course:
  through: 2026-03-05T08:00:00Z
  goals:
    - id: speed
      state: active
      now: Two parts printed, the nozzle still clogs
      pages: [events/2026-03-02-nozzle, events/2026-03-04-trial]
  outside: [events/2026-03-03-poster]
  marks:
    - {page: events/2026-03-02-nozzle, kind: stuck, text: Nozzle clogged three times}
    - {page: events/2026-03-03-poster, kind: turn, text: Drew a poster instead of printing}
```

- Declare up to five current goals. Keep `label` within 24 characters and the other texts within 200. `from` names the page that records the owner's decision.
- Paths start at the wiki root, with or without `.md`. The build stops on a missing page, an unknown state or a page listed both under a goal and `outside`.
- A goal shows its state and `now` from the latest check by `through`. Choose `active`, `pause`, `done`, `me` or `them`. Until a check covers a goal, the window says that it is not checked yet.
- Pages add up over all checks. If a later check places the same page elsewhere, the later one wins.
- A mark is a `decision`, a `turn` or `stuck`, with up to 60 characters. Marks follow the time in `generated.at`, or the date in the file name. A later check that marks the same page replaces its mark. A folded topic shows its latest mark and counts the others.
- The window counts events that say they were written after `through`. It reads `generated.at` and ignores pages without it.
- If several pages declare `x-goals`, the map shows none of them and the report warns.

The [course check instructions](../skills/meatmap-course/SKILL.md) tell an agent how to place pages and what to look for.

### Check for a stale export

Run this [local example](examples/review.json) from the product root. It has four articles and five links.

```sh
python3 -IB okf/build.py okf/examples/review.json --map ./map.mjs -o review
python3 -IB okf/build.py okf/examples/review.json --map ./map.mjs -o review --check
```

Before handing off the map, rerun the build with `--check`. Keep the same renderer, output path, snapshot, `--project` setting and citation settings. The check builds in a temporary directory and compares the result with the managed output. It can still read remote sources if the descriptor selects them. Use local files or a snapshot to work offline.

| Exit | Meaning | Next action |
| --- | --- | --- |
| 0 | Output matches | Review warnings and check the evidence. |
| 2 | Output missing or out of date | Inspect the input changes. Rebuild without `--check` and check again. |
| 1 | Build failed or output was edited | Inspect the error. Preserve manual changes. |

The JSON describes the candidate build. With `--check`, `changed` tells you whether a build would replace the output. The check leaves the destination untouched. It cannot detect an omitted claim or authenticate an input.

Run the check at the end of a task or add it to a build you control. No process runs in the background.

## Cite a source beside a claim

Use a stable ID from `sources` in the Markdown text. The reader numbers citations in order of first use. Select a number to open its reference below the paragraph, list or table. Uncited resources appear under **Article sources**.

The report flags missing labels in ordinary prose. This check covers the builder's Markdown subset. Also run the OKF validator on the original wiki.

```markdown
---
type: note
title: Checking the print interval
sources:
  - id: timing
    title: Workshop timings
    resource: https://example.org/timings
x-open-questions:
  - id: reason
    status: source-needed
    question: Who chose the interval?
    reason: The record gives a duration but names no author.
---
# Checking the print interval

Measure after twelve minutes.[^timing]

Who chose the interval? **Source needed.**
```

This fictional example uses `x-open-questions`, an optional Meat Map extension. If a plain paragraph matches the exact question and bold label, Meat Map turns it into an expandable note. Other readers can still display the paragraph. If the paragraph is missing, Meat Map appends the note.

Give each gap a distinct ID and question. A missing footnote target also displays **Source needed**. Keep the question open until the evidence is available.

### Check an exact revision offline

An OKF resource can be a [qualified Software Heritage identifier](https://github.com/swhid/specification/blob/main/Chapters/6.Qualified_identifiers.md) for a Git file. For example, [line 19 of an earlier README](https://github.com/insearcher/meatmap/blob/fc66930d57584ae9b78efaaf6d9c6aac7ffdc41a/README.md?plain=1#L19) offered a prompt to a coding agent.

```yaml
sources:
  - id: guide
    title: Meat Map README
    resource: "swh:1:cnt:83ac1377aece80f1eee9fc5729accbe2e47da3bf;anchor=swh:1:rev:fc66930d57584ae9b78efaaf6d9c6aac7ffdc41a;path=/README.md;lines=19"
```

Write `[^guide]` beside the claim. By default, the viewer can display and copy the identifier but reports that Git was not checked.

To verify the reference, explicitly supply a trusted policy outside the wiki and output directory. Review every entry. This example assumes a local Meat Map repository next to `policy.json` and explicitly allows the public link and line excerpt.

```json
[
  {
    "repo": "meatmap",
    "github": "insearcher/meatmap",
    "includeLines": true,
    "references": [
      "swh:1:cnt:83ac1377aece80f1eee9fc5729accbe2e47da3bf;anchor=swh:1:rev:fc66930d57584ae9b78efaaf6d9c6aac7ffdc41a;path=/README.md;lines=19"
    ]
  }
]
```

```sh
python3 -IB okf/build.py my-wiki --map ./map.mjs --citation-policy policy.json --project -o reading
node map.mjs render reading/project copy.html --citation-policy policy.json
```

- List each distinct SWHID exactly once in the policy. Use one binding per local store. Repository paths are relative to the policy file. Only the operator chooses repositories. The builder never runs Git fetch or contacts Software Heritage. Missing objects, changes to the set of SWHIDs, an incorrect file or an invalid range stop the build before it replaces the output.
- Supply a trusted local Git SHA-1 repository with the required history. Each reference needs the complete blob ID, a full commit anchor and a URL-escaped absolute path within the tree. You can also specify an LF-terminated line or an inclusive range such as `lines=2-5`. The reader accepts regular files up to 8 MiB. Keep an independent backup of the cited revisions. A reference alone cannot restore the source.
- **Matched to Git** means the builder verified the file's identity and the availability of the cited lines at build time. Assess the meaning of the text separately. The policy stays local. The intermediate project retains the authored references. Recheck them when rendering again.
- Omit `github` to avoid generating a public link. Omit `includeLines` to keep source bytes out of the HTML. Enabling it includes only selected UTF-8 lines, up to 20 lines and 4096 bytes per excerpt. A whole-file reference never exports its contents. Review identifiers, file paths inside references, questions and excerpts before sharing.

## Combine repositories

The snapshot contains both the catalog and the separate manual it points to, so you can run this fictional two-repository example offline.

```sh
python3 -IB okf/build.py okf/examples/multiple/sources.json \
  --snapshot okf/examples/multiple/snapshot.json --map ./map.mjs -o combined
```

The example has four cards, two section links and one cross-repository reference. Its synthetic commit IDs and URLs are for local testing only.

The snapshot stores the tree inventory and Markdown by repository. In offline mode, the builder verifies file sizes, Git blob IDs and the reconstructed tree against the descriptor without falling back to HTTP. You still have to trust the provider to match each commit to the right tree.

For local sources, use a descriptor like this one. Paths are relative to the JSON file. Give each source a unique name. The builder uses it as a prefix for that source's IDs.

```json
{
  "format": 1,
  "sources": [
    {"name": "desk", "local": "catalog", "root": "library/map"},
    {"name": "guide", "local": "manual", "root": "wiki"}
  ]
}
```

For public GitHub sources, replace the fictional values in `multiple/sources.json` under `examples/` with your repositories and full commit IDs. Use 40 lowercase hexadecimal digits per commit ID. You can also supply matching tree IDs. Omit `--snapshot` for anonymous HTTPS reads.

You can pass a single GitHub URL as input, including a `/tree/<ref>/wiki` URL. The builder resolves a branch once per build. To reproduce that edition, use the commit in the report. The builder reads only selected repositories and never follows links to discover more sources. API limits and unavailable versions can stop a build.

The descriptor also accepts the following optional keys.

- `pages`, keyed by `name/path.md`, with overrides such as `id`, `parent` and `why`
- `first` for ordered IDs
- `views`, including `main`. List `synthesis` page IDs under `groups` to fold their pages. If the index lists them, the map stays open and hangs the pages below each topic. Otherwise it opens in Overview. Each needs at least two pages under it. Write `"groups": "auto"` to do this for every topic as soon as it has two pages of its own. A topic is a `synthesis` page under the index or under an area
- `section_reason`, with placeholders `{parent}` and `{child}`
- `parent_reason`, with the declared `{parent}`

Setting `whole: true` explicitly selects an entire public repository, including hidden Markdown and logs. Review each source and the finished HTML before sharing. The HTML embeds text, links and source metadata. Opening an external link can take you outside the offline viewer.

## Verify and optionally publish

```sh
python3 -IB okf/tests/run.py --map ./map.mjs
```

The tests use temporary directories, synthetic snapshots and a transport double. For each build, they run the stock checker and renderer, verify directed routes and use the renderer's layout functions to check compatible folds and reopening. The projection test checks the geometry on both axes at five scales without automating a browser.

Limits include 32 sources, 1,000 documents, 2 MiB per document, 32 MiB of Markdown per source. A map whose index lists its topics always stays open, so the build checks that every card has its own place below its topic. Any other map can have up to 30 groups. The build checks every folding combination of up to ten of them. With more, it checks each group and pair on its own, all groups but one, and all of them together.

The [Pages example](examples/pages.yml.example) is inactive. It shows how to publish from a repository containing this distribution, either manually or after a push to `main`. The workflow prepares a temporary Python environment and uploads only the generated HTML.

Before enabling the workflow, review the content, check the pinned action versions, configure Pages for Actions and obtain deployment approval. After approval, copy the example to `.github/workflows/pages.yml` in your own repository. The example deploys the workshop. Change its input to the intended Wiki before publishing your own content.

The build reads repository contents. Only deployment needs Pages and OIDC write permissions.
