# <img src="brand/mm.svg" width="48" alt=""> Meat Map

**Pick up where the last coding agent left off.** Meat Map turns linked Markdown into one interactive HTML file you can read offline. Pick a decision to see which reports support it and what still needs checking. When you switch agents, pass along the project files.

**[Can we still ship? Try the handoff](https://insearcher.github.io/meatmap-history/ship/)** · [Watch the 53-second handover](https://insearcher.github.io/meatmap-history/demos/handover.mp4) · [Explore the project history](https://insearcher.github.io/meatmap-history/) · [Try it on your project](#give-an-agent-the-task)

[![Five highlighted cards on the development map lead from the team review through two reports and the walkthrough to the next assignment. The other topics are dimmed. The team review is open on the right.](docs/images/reading-path.jpg)](https://insearcher.github.io/meatmap-history/#article/packet/?section=after-the-decision&question=two-checks)

## Both checks were done. Could we use the new rules?

While building Meat Map, we asked one reviewer to check access to two reports and another to check which instructions the agents received. Both reports opened. The new rules were on the merged branch, but the one installation we checked still gave agents the old rules. The decision to update it was still open.

1. [Read the evidence](https://insearcher.github.io/meatmap-history/#article/packet/?section=after-the-decision&question=two-checks). Compare the two rows in the team review. What did each reviewer actually check?
2. [Open the next agent’s map](https://insearcher.github.io/meatmap-history/demos/handoff.html#article/handover/?question=checks). We gave a second agent the first agent’s files and two more notes. It revised the answer and suggested what to check next without seeing the original chat.
3. [Replay both builds](https://github.com/insearcher/meatmap-history/tree/main/handoff). You can recover the first agent’s original Markdown from the second agent’s project.

In this single offline exercise, the map grew from 11 articles and 13 links to 15 articles and 22 links. The agents chose the evidence and wrote the Markdown. The CLI checked the structure and drew the map. We haven't measured whether readers find it easier to pick up the work.

### What if a report changes?

In this fictional example, a tester corrects a latency measurement from 184 to 284 ms. The limit is 200 ms, but the release decision still says “Ship”. [Try the six-note handoff](https://insearcher.github.io/meatmap-history/ship/) in your browser and trace the decision back to the corrected report.

If you record which version of a report you used and keep its history, Meat Map can flag decisions that depend on an older version. In this example, the latency review and the release decision need another look. The client review stays current. Even a correction to 185 ms, still under the limit, raises the same flags. A reviewer decides whether the new number matters.

[Replay the four checks locally](https://insearcher.github.io/meatmap-history/ship/#replay) with Node.js 22+. In a separate small trial, all four Codex sessions caught the conflict, including the two that got only the Markdown files.

### A larger example

[Review a proposed change to OpenSpec](https://insearcher.github.io/meatmap-history/demos/openspec.html#article/corpus/?section=find-a-topic&question=explore). An archived requirement and the current one have the same heading. Which matches the code? The map groups 664 indexed Markdown paths into 51 cards. It includes five Markdown excerpts, a line of code and summaries of two pull requests. [Rebuild the example offline](examples/openspec/).

## Where to start

| I want to… | Start here |
| --- | --- |
| Pick up a project after a break | [Try the handover exercise](https://github.com/insearcher/meatmap-history/blob/main/wiki/try.md) |
| Try the reader offline | [Open the ferry example](#open-the-example) |
| Map my Markdown wiki | [Use the OKF converter](#build-a-map-from-your-wiki) |
| See whether the work still serves the goals | [Spot the misplaced task](https://insearcher.github.io/meatmap-history/goals/) or [see how goals work](#keep-the-goals-in-view) |
| Connect multiple repositories | [Try the two-repository example](okf/README.md#combine-repositories) |
| Follow a live project beside a BB thread | [Install the BB plugin](integrations/bb/README.md#install) |
| Work with Codex, Claude Code or BB | [Install the offline skill](docs/install-skill.md) or [copy a one-time prompt](#give-an-agent-the-task) |
| Check which revision an agent cited | [Look up an exact edition](#check-a-citation) |
| Help improve the reader | [Try a first contribution](CONTRIBUTING.md#try-a-first-contribution) |

## Open the example

Download the [source ZIP](https://github.com/insearcher/meatmap/archive/refs/heads/main.zip), extract it and open `viewer.html` in a browser. The example follows a fictional harbour as it decides whether to run a Saturday ferry. You can read it offline without starting a server or installing packages. See [Releases](https://github.com/insearcher/meatmap/releases) for versioned downloads.

1. Select **Run four Saturday trips** and follow its incoming link to the estimate. On a phone, tap a card to preview the article, then tap **Read**.
2. The two estimates start folded into one card. Choose **Details** to see the full map, then **Overview** to fold them again.
3. Highlight **How many fares cover the boat?** to see which articles support the calculation.

A base with an index and topics opens as a **Star**, and nothing is folded. The project stands in the middle, its areas and topics leave in every direction, and each article is a dot that grows outwards from the one it relies on. Names of articles appear where there is room, and more of them as you zoom in. Press a topic to bring it closer and a dot to read the article. Its path lights up, from what led to it to what came of it. If articles have a state, **By state** arranges the same star by what is in progress, paused or awaiting a reply. The bar above the map highlights one kind of article or one state, such as every open question. With a keyboard, the arrow keys move over the map and **Enter** opens an article.

Choose **Stories** in the header to follow each topic step by step. A topic is a panel, and its articles run from left to right, from what came first to what followed. Zoom in for the names of the articles, and closer still for their text.

Choose **Tree** to see the same base as a table of contents. Each row of large cards is a level, from the project to its areas and topics, and the articles of a topic hang below it.

The ferry example has no such index, so it opens in **Overview** with one step folded. A link in the text to another article opens it on the map, and your browser’s Back button returns to the article you came from.

A map without an index follows the window. When four or more cards share a level, they stack in a column in a tall window and form a row in a wide one. A map with smaller levels runs along the longer side. Use the arrows beside the zoom controls to choose a direction yourself. **Full map** fits the entire graph on screen. When you highlight a question, use the arrows beside the step count to read the articles in order.

Use the buttons at either end of the header to open the contents on the left or the selected article on the right. On wide screens you can keep both panels open. Press **Esc** to close a panel.

### Share a reading position

Select a card, then choose **… → Share a link**. Pick the article, a section, its topic or the highlighted question. **Open here** previews the destination. **Copy link** keeps the question highlighted when someone follows your link.

On a website you get the map URL without its query string. In a local file or embedded preview you get just the part starting with `#`, so your computer’s path stays private. Append it to the address of the same map. For example, `#article/question/?section=trial-rule&question=budget` opens **Trial rule** in the ferry example.

The link follows the current map. Renaming a heading can break a section link. To cite an exact revision, [keep a pin](#check-a-citation).

## Build your own map

### Export a map

Run these commands from the repository root. All you need is Node.js 22 or later and the included template.

```sh
node map.mjs check example
node map.mjs render example ferry.html
```

The check should report **5 documents, 5 links and 0 needing review**. Open `ferry.html` in your browser. The file contains the reader and the articles.

To create your own project, copy [example/](example/), edit `project.md` and the articles in `docs/`, then adjust `views/main.md`. Each article has a stable ID. On the receiving article, use `from` to name the input. See the [agent guide](docs/agent-guide.md) for a minimal article, source links and machine-readable checks.

Replace `example` in both commands with your project folder. Use a fresh output filename if you want to keep an earlier export. Rendering to the same file can overwrite it. Keep `viewer.html` beside `map.mjs` for future exports.

**Review every article before sharing.** The HTML includes the current text, names, source addresses and links, even for articles in folded groups. Anyone with the file can read those articles. Readers still need their own access to the sources behind external links.

### Build a map from your Wiki

The converter supports a [subset of Open Knowledge Format 0.3](okf/README.md#bring-a-wiki). You need Node.js 22+, Python 3.10+ and PyYAML. Python’s `-I` flag ignores packages installed with `pip install --user`. Check that Python can import PyYAML, then build the workshop example from the repository root.

```sh
python3 -IB -c 'import yaml'
python3 -IB okf/build.py okf/examples/workshop --map ./map.mjs -o demo
```

Open `demo/index.html`. You should see four cards and three links.

For your own wiki, use a folder with an `index.md` and choose an output path outside it that doesn’t exist yet. The converter creates the directory. **It also exports Markdown files the index doesn’t list.** By default, it skips hidden entries and `log.md`. Start with copies of notes you can share. Check the warnings in `report.json` and keep that report local.

<details>
<summary>Try two notes and follow a link between them</summary>

Create an empty `notes/` folder in the repository root. Add these three files.

`notes/plan.md`

```markdown
# Plan

[Read the timings](source.md)
```

`notes/source.md`

```markdown
# Timings

Every seven minutes.
```

`notes/index.md`

```markdown
---
okf_version: "0.3"
---
# Notes

[Plan](plan.md)
```

Run this from the repository root. Let the converter create `demo-notes/`.

```sh
python3 -IB okf/build.py notes --map ./map.mjs -o demo-notes
```

In `demo-notes/index.html`, open **Plan** and follow **Read the timings**. You should see “Every seven minutes.” The two arrows on the map group **Plan** and **Timings** under **Notes**. The link between the notes is in the text.

</details>

The [OKF guide](okf/README.md) explains which files enter the export and how to combine repositories.

The optional [Pages workflow](okf/examples/pages.yml.example) builds the workshop demo. Review the inputs, credentials and destination before enabling it.

### Keep the goals in view

Agents can finish a lot of work without getting closer to what you wanted. A wiki in OKF can record your long-term goal, a few current ones and a sign that each is done. A target button in the corner of the map then opens them at any level.

- Select a goal to highlight the articles that moved it. **Outside current goals** shows the rest.
- **Turning points** lists the decisions, detours and stalls in time order. The same short marks hang under their cards.

Two sets of agent instructions keep this up to date. [Edit the goals](skills/meatmap-goals/SKILL.md) applies only when you ask for a change, and it records what the goal was before. [Check the course](skills/meatmap-course/SKILL.md) compares recent work with the goals and writes a report. The BB plugin includes both. For another agent, copy the two folders from `skills/` to its skills folder. The [OKF guide](okf/README.md#keep-the-goals-in-view) describes the fields.

This part is new and we are still trying it on our own projects.

### Give an agent the task

If you plan to do this often, you can [install the standalone skill](docs/install-skill.md) with one prompt. It includes a local copy of the tools.

For a single task in this checkout, copy the prompt below. Replace the two placeholders with the files your agent may read and the decision you need to make.

```text
Use Meat Map and read docs/agent-guide.md. Work only from <approved files>.
I need to decide <question>. Trace the decision to its sources. Separate
the findings, the limits on each and one next check. Keep unknowns open.
Leave the inputs unchanged. In a fresh local folder, give me an editable
project, an offline HTML map, the check result and a repeatable command.
Show me how to find the evidence after this conversation ends.
Keep the work local.
```

### Follow a project in BB

The [BB plugin](integrations/bb/README.md) shows the same map in a tab beside the conversation. It follows a local Markdown project or OKF wiki, refreshes as the files change and opens the original messages behind a report. An agent connects the project once and every thread in it sees the same map. The plugin is an alpha.

### Keep it current

At the end of each task, ask the agent to update the same project and archive the previous version of any article it revises. Keep the approved source files, command and open question with the map. [Follow the handover guide](docs/agent-guide.md#hand-the-map-to-another-agent).

For a wiki, use the same build command each time. This example starts from [a descriptor with two explicit relationships](okf/examples/review.json).

```sh
python3 -IB okf/build.py okf/examples/review.json --map ./map.mjs -o review
python3 -IB okf/build.py okf/examples/review.json --map ./map.mjs -o review --check
```

The second command checks the export without changing it. It returns 0 if the export is current, 2 if it's missing or stale, and 1 if the check fails. [See how to refresh the export](okf/README.md#check-for-a-stale-export). Recheck the underlying claims when evidence changes.

## Check a citation

An agent can [pin and look up an article](docs/agent-guide.md#check-an-exact-edition) in a local Meat Map project. Try the ferry example. The second command should print the original question about the 19:00 crossing.

```sh
node map.mjs pin example question
node map.mjs lookup example ferry/question@128d56a8ff72
```

Both commands read local files without changing them. A pin identifies a revision. To open that revision after an edit, keep a copy of the cited file in the project archive.

For a claim about a line of code, [cite the file and commit beside the sentence](okf/README.md#cite-a-source-beside-a-claim). Give the builder an explicit list of permitted sources so it can check the local Git objects and include the selected lines for offline reading. Readers can expand **Source needed** to see which questions are still open.

## Contribute

[Follow development](https://github.com/insearcher/meatmap-history) to see how experiments shaped the reader, what remains open and how to continue a check.

Try [switching articles on an iPhone](https://github.com/insearcher/meatmap-history/blob/main/wiki/phone-test.md) or look for a [good first issue](https://github.com/insearcher/meatmap/labels/good%20first%20issue). The [contribution guide](CONTRIBUTING.md) explains how to report a result and propose a change.

## Test and rebuild

Run `node --test tests/*.test.mjs` for the reader and CLI. See [local checks and builds](CONTRIBUTING.md#local-checks-and-builds) for converter and plugin tests and how to rebuild the template.

## Acknowledgements

Thanks to [@andrw-sh](https://github.com/andrw-sh) for advising on Meat Map.

## License

[MIT](LICENSE) covers the original code, documentation and fictional examples. See the [logo and distribution terms](NOTICE.md), [component origins](docs/provenance.md) and [third-party notices](THIRD_PARTY_NOTICES.txt).

The ferry animation illustrates the fictional example included in the repository. The development map screenshot shows an excerpt from [The story of Meat Map](https://github.com/insearcher/meatmap-history/tree/d84a995d66700dcc0902c484a5506462fb5e8288) and the recording of the team review comes from [an earlier edition](https://github.com/insearcher/meatmap-history/tree/f57a0929f773ca9aca4f37988d023784a6fe4c81). Both are by insearcher, © 2026, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The reader renders the original text as a graph and articles.

The handover animation adapts [two agents’ project files](https://github.com/insearcher/meatmap-history/tree/main/handoff) by insearcher, © 2026, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). It shows selected excerpts and shortened terminal output. OpenSpec data and excerpts retain their [MIT notice](examples/openspec/LICENSE-OpenSpec.txt).
