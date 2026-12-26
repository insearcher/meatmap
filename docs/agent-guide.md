# Prepare a map with a coding agent

For repeated local builds in Codex, Claude Code or BB, [install the offline skill](install-skill.md). You can also use this guide directly in the source checkout.

Tell the agent who will read the map and which sources it may use. Give it the project folder and a new path for the HTML file. You can paste this prompt into the session.

> Prepare a map from the approved sources. Keep each decision, proposal and report distinct. Preserve the wording and scope of each claim, link it to the relevant input and flag unresolved questions. Check the project and render a local HTML file. Report the output path, review queue and any evidence you could not verify. Leave publication to the owner.

## Build an existing Wiki

For OKF, use the [converter](../okf/README.md) directly. From the viewer root, run `python3 -IB okf/build.py /path/to/wiki --map ./map.mjs -o /path/to/new-output` with approved paths. Choose a new output directory outside the input directory.

The builder reads every selected Markdown file, including unlisted pages. For multiple inputs, use a trusted descriptor. Keep network access off unless the user approves public GitHub reads. Never fetch a repository just because an article links to it.

Check the document count, warnings and selected revisions in `report.json`. Keep that file local. Open `index.html` and follow a link back to its source. Report what you checked. If the Wiki needs no custom edits, stop there.

## Prepare a custom project

1. Read the existing project. If you're starting in a new folder, use [the ferry example](../example/) as a guide to the format. Keep the original sources intact. Before presenting a new project, replace every sample name, label, link and article body.
2. Put the project ID and heading in `project.md`. Create one file per article under the project's `docs/`. Use a stable lowercase ID that matches the filename without `.md`. Keep the ID when correcting an article. Keep a decision in its own article even after a new decision supersedes it.
3. Start each file with a header delimited by `---`. Write each field value as JSON on a single line. Put the Markdown heading immediately after the closing delimiter. In this fictional example, the project already has an article called `estimate`.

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

For real records, say who made each claim. Use `origin: "recorded"` for direct records and `origin: "reconstructed"` for reconstructions. A report that someone checked a proposal doesn't mean anyone approved it.

4. List the strongest original source first in `materials`. Replace the sample URL below with an authorized HTTPS address. Point to the exact source version when possible. Omit the field if you have no authorized address.

```text
materials: [{"kind":"document","label":"Pilot report","ref":"https://example.org/report"}]
```

5. Choose the initial article, groups and reading paths in `views/main.md`. Check that every link points from an input to its continuation. Fold a group and verify that the map still explains its incoming and outgoing dependencies.

To mention another article in the text, link to its address on the map, such as `[the estimate](#article/estimate/)`. To open a section, append its heading, such as `?section=cost`. The OKF converter writes these addresses for you. Such a link is for navigation. Record a dependency in `links`.

## Which findings need review?

A `links` entry alone won't flag a finding when a report changes. In a native project, put the versions you relied on in `uses`. Give independent findings their own articles so you can review them separately.

Work in a temporary copy of the folder containing `map.mjs`, outside any installed skill. Stop if `practice/` already exists. Copy `example/` to `practice/`. Stop on errors in steps 1–4.

1. Run `node map.mjs pin practice demand` and `node map.mjs pin practice cost`. Each command prints a JSON object.
2. Add `uses: [<demand>,<cost>]` just above the closing `---` in `practice/docs/estimate.md`. Replace each placeholder, including the angle brackets, with the corresponding JSON object. Keep it on one line and save the file.
3. Run `node map.mjs pin practice estimate`. Insert its JSON object in `uses: [<estimate>]` the same way in `practice/docs/trial.md` and save.
4. Create `practice/editions/`. Copy `demand.md`, `cost.md` and the updated `estimate.md` from `practice/docs/` into it, byte for byte. Name each copy `<edition>.md` using the full `edition` from its pin. Run `node map.mjs check practice --json`. The queue should be empty.
5. Append “The crew cost still needs a quote.” to `practice/docs/cost.md`. Run the check again. Expect exit code 2. The estimate needs `review`, the trial is `blocked` and demand stays `current`. Without the archived cost report, the estimate shows `missing` instead.

If you copied a note into the project, editing the original alone leaves both the article and the result of `check` unchanged. Bring the correction into the article, then decide whether it changes your conclusion before replacing a pin.

## Check the result

Run these commands from the viewer root, substituting your project and output paths.

```sh
node map.mjs check example --json
node map.mjs render example ferry.html
```

The check reports the project ID, title, document metadata, revisions, `queue` and `pending`.

- Exit 0 means the structural checks passed and the queue is empty.
- Exit 2 means some documents need review. Inspect the entries before treating the result as current.
- Exit 1 indicates an error. Fix the input before exporting.

Open the HTML and trace one decision back to its source. If the exact edition is missing, record the gap. A newer edition may support a different claim.

The HTML includes current article bodies and excludes earlier editions used for checks. Check what the intended reader may access. Remove private content from the export input, including hidden articles and link targets.

## Hand the map to another agent

Start with the decision someone needs to make. If two reports answer different questions, keep them separate. In [our first delivery](https://github.com/insearcher/meatmap-history/tree/main/handoff/first), the reports opened successfully while the installed rules still lacked the change. A single status would have hidden that difference.

1. Save the editable inputs, the exact source references and the build command. Record what you could inspect, what you observed and which decision still needs an owner.
2. Before revising a native article, [pin it and archive the original](#check-an-exact-edition). Keep its ID and give new findings their own IDs. Update the reading order and connect each conclusion to its inputs. Keep the earlier reports intact.
3. For an OKF wiki, edit the source Markdown and [declare the reasons in the descriptor](../okf/README.md#keep-a-decision-connected). Preserve the previous wiki and project separately. Rebuilding with `--project` replaces the generated files without creating an editions archive.
4. Check the project, export the map and repeat the build. Follow the links from the decision to both reports. Recover one old citation. An empty queue alone cannot establish that the reports are true.
5. Pass on the reviewed files, tool version and instructions, including what to check next. Use a section link for readers and a full pin for an exact citation. The agent needs the editable project and permitted archive to continue.

[Run the two real builds](https://github.com/insearcher/meatmap-history/tree/main/handoff) or [read the experiment](https://github.com/insearcher/meatmap-history/blob/main/wiki/second-handoff.md).

## Check an exact edition

Use the project folder containing `project.md`. If your source is a wiki, use the [OKF converter](../okf/README.md) with `--project` and point these commands at the exported `project/` directory. Keep the source revision too. A generated article can differ from the original Markdown.

1. Run `node map.mjs pin example question`. It prints a JSON object containing the article ID, the full edition and the basis used to check dependencies. A missing article or unresolved input stops the command.
2. For a durable citation, include the full edition in the format `project-id/article-id@edition`. Get the project ID from `node map.mjs check example --json`. A 12-character prefix also works if it identifies exactly one edition of this article in this project.
3. If you need to retrieve the original locally, save its exact bytes at `editions/<full-edition>.md` inside the project before editing. The commands do not make a backup or search Git for you.
4. Run `node map.mjs lookup example ferry/question@128d56a8ff72`. The command writes the exact Markdown, including its header, to standard output. It warns on standard error if the edition is older or the current file has unresolved inputs. If the reference is missing, ambiguous or mismatched, the command fails without printing any article.

Share archived material only with the original audience. The HTML export contains only current article bodies.
