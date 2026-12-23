# Prepare a map with a coding agent

For repeated local builds in Codex, Claude Code or BB, [install the offline skill](install-skill.md). You can also use this guide directly in the source checkout.

Give the agent the project folder, the intended readers, the sources it may use and a new HTML output path. The following task can be copied into an agent session.

> Prepare a map from the approved sources. Keep each decision, proposal and report distinct. Preserve the wording and scope of each claim, link it to the relevant input and flag unresolved questions. Check the project and render a local HTML file. Report the output path, review queue and any evidence you could not verify. Leave publication to the owner.

## Build an existing Wiki

For OKF, use the [converter](../okf/README.md) directly. Run `python3 -IB okf/build.py /path/to/wiki --map ./map.mjs -o /path/to/new-output` from the viewer root with approved paths. Use a new directory outside the input. The builder reads all selected Markdown, including unlisted pages. Use a trusted descriptor for multiple inputs. Keep network access off unless the user approves public GitHub reads. Never fetch repositories just because an article links to them.

Check the document count, warnings and selected revisions in `report.json`. Keep that file local. Open `index.html` and follow a link back to its source. Report what you checked. If the Wiki needs no custom edits, stop there.

## Prepare a custom project

1. Read the existing project or start in a new folder using [the ferry example](../example/) as a format reference. Keep original sources intact. Replace every sample name, label, link and body before presenting a new project.
2. Use `project.md` for the project ID and heading. Create one file per article under the project's `docs/`. Use a stable lowercase ID matching the file name without `.md`. For a correction, keep the same ID. Preserve an earlier decision as a separate article when a new decision supersedes it.
3. Start each file with a header delimited by `---`. Each field value is JSON on a single line. Put the Markdown heading immediately after the closing delimiter. Here is a fictional example for a project that already contains an article called `estimate`.

```markdown
---
id: "trial"
role: "decision"
by: "Route manager"
origin: "example"
links: [{"from":"estimate","rel":"supports","why":"Expected fares cover the extra trip."}]
---
# Run four Saturday trips

Review paid fares after the fourth trip.
```

For actual records, identify who made the claim and distinguish direct records from reconstructions. Use `origin: "recorded"` or `origin: "reconstructed"` as appropriate. A report that someone checked a proposal does not establish approval.

4. Put the strongest original first in `materials`. Use a permitted HTTPS address that identifies the source version where possible. Replace this illustrative header field with a real, authorized reference or omit it when no such address is available.

```text
materials: [{"kind":"document","label":"Pilot report","ref":"https://example.org/report"}]
```

5. Choose the initial article, groups and reading paths in `views/main.md`. Check that every link points from an input to its continuation. After folding a group, verify that its incoming and outgoing dependencies are still explained.

## Check the result

Run from the viewer root, replacing the example paths with the chosen project and output.

```sh
node map.mjs check example --json
node map.mjs render example ferry.html
```

The check reports the project ID, title, document metadata, revisions, `queue` and `pending`. Exit 0 means the structural checks passed with an empty queue. Exit 2 means some documents need review. Inspect the entries before treating the result as current. Exit 1 indicates an error. Fix the input before exporting.

Open the result and follow one decision back to its source. If an exact edition is missing, record the gap. A newer edition may support a different claim. The HTML carries the current article bodies. Prior editions used for checks stay outside it. Check the intended reader's access and remove private content from the export input, including hidden articles and link targets.

## Check an exact edition

Use the project folder containing `project.md`. If your source is a wiki, use the [OKF converter](../okf/README.md) with `--project` and point these commands at the exported `project/` directory. Keep the source revision too. A generated article can differ from the original Markdown.

1. Run `node map.mjs pin example question`. It prints a JSON object containing the article ID, the full edition and the basis used to check dependencies. A missing article or unresolved input stops the command.
2. Keep the full edition in a durable citation. The format is `project-id/article-id@edition`. Get the project ID from `node map.mjs check example --json`. A 12-character prefix also works if it identifies exactly one edition of this article in this project.
3. Before editing, preserve the original bytes at `editions/<full-edition>.md` inside the project if you want to retrieve that version locally. The commands do not make a backup or search Git for you.
4. Run `node map.mjs lookup example ferry/question@128d56a8ff72`. Standard output contains the exact Markdown, including its header. A warning on standard error marks an older edition or a current file with unresolved inputs. Missing, ambiguous and mismatched references fail without printing any article.

Keep archived material within the original audience. The HTML export still contains only current article bodies.
