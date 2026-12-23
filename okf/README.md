# Build an offline map from OKF

Run from the root of a standalone Meat Map distribution. Keep `map.mjs`, `viewer.html`, the renderer modules and this `okf/` directory together. Use Node.js 22+, Python 3.10+ and PyYAML available to that Python in isolated mode.

```sh
node --version
python3 -IB -c 'import yaml; print(yaml.__version__)'
python3 -IB okf/build.py okf/examples/workshop --map ./map.mjs -o demo
```

Open `demo/index.html` directly. The print queue leads to a question about checking a part. Change **12 minutes** in `okf/examples/workshop/wiki/check.md` and rerun the command. An identical run prints `"changed": false` and leaves file times intact.

Use a new output directory with an existing parent, outside your input. Keep `report.json` there for updates. It records input identities, page digests, warnings, graph checks and output hashes. A build stops on an unrelated directory or changed output files. Use one writer and a trusted descriptor, renderer and output directory. Reports help detect accidents. They do not authenticate files. A process crash during folder replacement may require recovery from the staging directory.

## Bring a wiki

Pass a local directory, its `index.md` or the repository folder. The builder detects `index.md` at the root, in `wiki/`, `map/` or `library/map/`. Resolve ambiguity with `--root wiki`. Add `--project` to retain ordinary `meatmap/1` files.

```sh
python3 -IB okf/build.py okf/examples/workshop/wiki/index.md --map ./map.mjs --project -o editable
node map.mjs check editable/project
node map.mjs render editable/project copy.html
```

This reader handles an OKF 0.3 subset. Use UTF-8 Markdown, YAML front matter, `okf_version: "0.3"` on the index, and inline links like `[Queue](queue.md)`. A first heading supplies the display title. All Markdown under the selected root enters the map, including unlisted pages. Hidden entries and `log.md` are skipped by default. Local symlinks are rejected. The index establishes order. A page belongs to its nearest enclosing index unless an explicit parent is given. Repeated links and fragments do not make duplicate cards. Ordinary links do not establish dependencies. Check the report for unresolved links. Local attachments are not copied.

Optional profile fields include `x-id`, `x-nsz-parent` (unambiguous ID or relative Markdown path), and `x-nsz-short`. A `type: Wiki` card can point to an explicitly selected repository through `x-nsz-repository`, `x-nsz-root` and a matching inline GitHub index link. A link using `main` is bound to the selected commit. A conflicting fixed index revision or `x-nsz-commit` stops the build. These fields are extensions. Use a separate validator for full OKF conformance.

## Keep a decision connected

The contents tell you where a report lives. A separate relationship tells the next agent why you used that report. In [Meat Map History](https://github.com/insearcher/meatmap-history/blob/main/story.json), two findings support one conclusion. Put incoming links on the receiving page in the JSON descriptor. For example, the following entry belongs inside `pages` when both article IDs exist.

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

Use stable article IDs in `from`. Each relationship needs a reason. Use `supports` for evidence and `follows` for a later step. The converter rejects missing inputs, self-links, duplicate input and relation pairs, and cycles in this chain. Ordinary Markdown links remain navigational. The optional page fields `origin`, `state` and `textKind` follow the native article format. For example, mark a finished summary of a reconstructed check with `"origin": "reconstructed"`, `"state": "done"` and `"textKind": "summary"`. A completed check only describes that check.

### Check for a stale export

Run this [local example](examples/review.json) from the product root. It has four articles and five links.

```sh
python3 -IB okf/build.py okf/examples/review.json --map ./map.mjs -o review
python3 -IB okf/build.py okf/examples/review.json --map ./map.mjs -o review --check
```

At handover, repeat the same build with `--check`. Keep the renderer, output path, snapshot, `--project` and citation settings consistent. The check builds in a temporary directory and compares the candidate with the managed output. It can still read remote sources if the descriptor selects them. Use local files or a snapshot for offline work.

| Exit | Meaning | Next action |
| --- | --- | --- |
| 0 | Output matches | Review warnings and check the evidence. |
| 2 | Output missing or out of date | Inspect the input changes. Rebuild without `--check` and check again. |
| 1 | Build failed or output was edited | Inspect the error. Preserve manual changes. |

The JSON describes the candidate. With `--check`, `changed` tells you whether a build would replace the output. The check leaves the destination untouched. It cannot detect an omitted claim or authenticate an input. Run it at the end of a task or add it to a build you control. No process runs in the background.

## Cite a source beside a claim

Use a stable ID from `sources` in the Markdown text. A number in the reader opens the reference under its paragraph, list or table. Numbers follow first use. Uncited resources appear under **Article sources**. The report flags missing labels in ordinary prose. This check covers the builder's Markdown subset. Also run the OKF validator on the original wiki.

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

The example is fictional. `x-open-questions` is an optional Meat Map extension. A matching plain paragraph with the exact question and the bold label becomes an expandable note. Other readers can still show that paragraph. If the paragraph is absent, Meat Map appends the note. Use a distinct ID and question for each gap. A missing footnote target also displays **Source needed**. Keep the question open until the evidence is available.

### Check an exact revision offline

An OKF resource can be a [qualified Software Heritage identifier](https://github.com/swhid/specification/blob/main/Chapters/6.Qualified_identifiers.md) for a Git file. For example, [line 19 of an earlier README](https://github.com/insearcher/meatmap/blob/fc66930d57584ae9b78efaaf6d9c6aac7ffdc41a/README.md?plain=1#L19) offered a prompt to a coding agent.

```yaml
sources:
  - id: guide
    title: Meat Map README
    resource: "swh:1:cnt:83ac1377aece80f1eee9fc5729accbe2e47da3bf;anchor=swh:1:rev:fc66930d57584ae9b78efaaf6d9c6aac7ffdc41a;path=/README.md;lines=19"
```

Write `[^guide]` beside the claim. By default the viewer can display and copy the identifier but reports that Git was not checked. To verify it, explicitly supply a trusted policy outside the wiki and output. Review every entry. This example assumes a local Meat Map repository next to `policy.json` and explicitly allows the public link and line excerpt.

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

- The policy lists each distinct SWHID exactly once. Use one binding per local store. Repository paths resolve relative to the policy. Only the operator chooses repositories. No Git fetch or request to Software Heritage runs. Missing objects, changes to the set of SWHIDs, an incorrect file or an invalid range stop the build before replacing the output.
- Supply a trusted local Git SHA-1 repository with the required history. Use the complete blob ID, a full commit anchor, a URL-escaped absolute path within the tree and optionally an LF-terminated line or inclusive range such as `lines=2-5`. The reader accepts regular files up to 8 MiB. Keep an independent backup of the cited revisions. A reference alone cannot restore the source.
- **Matched to Git** records a build-time match. The check establishes file identity and line availability. Assess the meaning of the text separately. The policy stays local. The intermediate project retains the authored references. Recheck them when rendering again.
- Omit `github` to avoid generating a public link. Omit `includeLines` to keep source bytes out of the HTML. Enabling it includes only selected UTF-8 lines, up to 20 lines and 4096 bytes per excerpt. A whole-file reference never exports its contents. Review identifiers, file paths inside references, questions and excerpts before sharing.

## Combine repositories

Run the fictional two-repository example offline. The catalog points to a separate manual. Both inputs are in the snapshot.

```sh
python3 -IB okf/build.py okf/examples/multiple/sources.json \
  --snapshot okf/examples/multiple/snapshot.json --map ./map.mjs -o combined
```

The example has four cards, two section links and one cross-repository reference. Its synthetic commit IDs and URLs are for local testing only. The snapshot contains the tree inventory and Markdown keyed by repository. Offline mode verifies file sizes, Git blob IDs and the reconstructed tree against the descriptor. Trust the provider of the commit-to-tree association. No HTTP fallback is used.

For local sources, use a descriptor like this one. Paths are relative to the JSON file. Each unique source name prefixes its IDs.

```json
{
  "format": 1,
  "sources": [
    {"name": "desk", "local": "catalog", "root": "library/map"},
    {"name": "guide", "local": "manual", "root": "wiki"}
  ]
}
```

For public GitHub sources replace the fictional values in `multiple/sources.json` under `examples/` with your own repositories, full lowercase 40-hex commit IDs and optional matching tree IDs. Omit `--snapshot` for anonymous HTTPS reads. A single GitHub URL can also be the input, including a `/tree/<ref>/wiki` URL. A branch is resolved once per build. Use the commit in the report to reproduce that edition. Only selected repositories are read. The builder never discovers sources by crawling links. API limits and unavailable versions can stop a build.

Optional descriptor keys include `pages` (keyed by `name/path.md`, with overrides such as `id`, `parent` and `why`), `first` (ordered IDs), `views` (including `main`), `section_reason` (placeholders `{parent}`, `{child}`) and `parent_reason` (declared `{parent}`). Treat `whole: true` as explicit selection of an entire public repository including hidden Markdown and logs. Review each source and the finished HTML before sharing. Text, links and source metadata are embedded. Opening external links can leave the offline viewer.

## Verify and optionally publish

```sh
python3 -IB okf/tests/run.py --map ./map.mjs
```

Tests use temporary directories, synthetic snapshots and a transport double. Each build calls the stock checker and renderer, verifies directed routes and checks compatible folds and reopening using the renderer's layout functions. The projection checks both axes at five scales. This is a geometry test. It does not automate a browser. Limits include 32 sources, 1,000 documents, 2 MiB per document, 32 MiB of Markdown per source and ten declared groups for exhaustive folding.

[Pages example](examples/pages.yml.example) is inactive. It illustrates a manual run or an update after a push to `main` in a repository containing this distribution. It prepares a temporary Python environment and uploads only the generated HTML. Before enabling, review the content, check the pinned action versions, configure Pages for Actions and obtain deployment approval. After approval, copy the example to `.github/workflows/pages.yml` in your own repository. The example deploys the workshop. Change its input to the intended Wiki before publishing your own content. The build reads repository contents. Only deployment needs Pages and OIDC write permissions.
