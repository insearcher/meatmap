# <img src="brand/mm.svg" width="48" alt=""> Meat Map

Meat Map turns linked Markdown articles into one interactive HTML file. Open it offline to trace a decision back to your team's notes and the reports your AI agents wrote.

**[Live demo](https://insearcher.github.io/meatmap-history/)** · [Build your own](#build-your-own-map) · [Agent guide](docs/agent-guide.md)

[![A fictional ferry chat becomes five linked Markdown notes. The map traces a four-trip trial back to 24 requests per sailing. A request is not a ticket sale.](docs/images/chat-to-map.gif)](#open-the-example)

In the [ferry example](#open-the-example), the team agrees to try four Saturday trips. Where did the estimate of 24 passengers come from? Open the ticket desk report to see what the team actually counted.

You or your agent write the linked notes. Meat Map reads those files. The chat in the animation is fictional.

<details>
<summary>Explore a real project in the browser</summary>

[![The handover exercise in Meat Map. A selected card leads to the team review and walkthrough, with the article open beside the graph.](docs/images/handover.jpg)](https://insearcher.github.io/meatmap-history/)

The demo maps the development of Meat Map itself. Open the contents and choose **Try the two checks**. Read **A team review** and decide what to hand over to the next shift. Then compare your answer with **The walkthrough**.

</details>

<details>
<summary>Watch a question lead to a section of the review (15 seconds)</summary>

![A question highlights one topic. Zooming in reveals three articles. The reader opens the team review and shares its After the decision section.](docs/images/reading.gif)

The recording starts in **Overview** with **Semantic zoom** enabled in the map menu.

</details>

## Where to start

| I want to… | Start here |
| --- | --- |
| Pick up a project after a break | [Try the handover exercise](https://github.com/insearcher/meatmap-history/blob/main/wiki/try.md) |
| Try the reader offline | [Open the ferry example](#open-the-example) |
| Map my Markdown wiki | [Use the OKF converter](#build-a-map-from-your-wiki) |
| Connect multiple repositories | [Try the two-repository example](okf/README.md#combine-repositories) |
| Work with Codex, Claude Code or BB | [Install the offline skill](docs/install-skill.md) or [copy a one-time prompt](#give-an-agent-the-task) |
| Check which revision an agent cited | [Look up an exact edition](#check-a-citation) |
| Help improve the reader | [Try a first contribution](CONTRIBUTING.md#try-a-first-contribution) |

## Open the example

Download the [source ZIP](https://github.com/insearcher/meatmap/archive/refs/heads/main.zip), extract it and open `viewer.html` in a browser. The file includes a fictional harbour's decision about a Saturday ferry. It works offline without a server or a package install. See [Releases](https://github.com/insearcher/meatmap/releases) for versioned downloads.

1. Select **Run four Saturday trips** and follow its incoming link to the estimate. On a phone, tap a card to preview the article, then tap **Read**.
2. Choose **Overview** to fold the two estimates into one card. Choose **Details** to reopen the full map.
3. Highlight **How many fares cover the boat?** to see which articles support the calculation.

The left button in the header opens the contents. The right button opens the selected article. On wide screens you can keep both panels open. Press **Esc** to close a panel.

### Share a reading position

Select a card, then choose **… → Share a link**. Pick the article, a section, its topic or the highlighted question. **Open here** previews the destination. **Copy link** keeps the question highlighted when someone follows your link.

On a website you get the map URL without its query string. In a local file or embedded preview you get just the part starting with `#`, so your computer’s path stays private. Append it to the address of the same map. For example, `#article/question/?section=trial-rule&question=budget` opens **Trial rule** in the ferry example.

The link follows the current map. Renaming a heading can break a section link. To cite an exact revision, [keep a pin](#check-a-citation).

## Build your own map

### Export a map

From the repository root, use Node.js 22 or later. These commands use only Node and the included template.

```sh
node map.mjs check example
node map.mjs render example ferry.html
```

The check should report **5 documents, 5 links and 0 needing review**. Open `ferry.html` in your browser. The file contains the reader and the articles.

To create your own project, copy [example/](example/), edit `project.md` and the articles in `docs/`, then adjust `views/main.md`. Each article has a stable ID. A link on the receiving article names its input in `from`. See the [agent guide](docs/agent-guide.md) for a minimal article, source links and machine-readable checks.

Replace `example` in both commands with your project folder. Use a separate output file. Rendering again can replace a previous export. Keep `viewer.html` beside `map.mjs` for future exports.

**Review every article before sharing.** An export includes the current texts, names, source addresses and links, even inside folded groups. Opening an external link requires access to the original. The viewer does not grant that access.

### Build a map from your Wiki

The converter supports a [subset of Open Knowledge Format 0.3](okf/README.md#bring-a-wiki). With Node.js 22+, Python 3.10+ and PyYAML available, run the workshop example from the repository root.

```sh
python3 -IB okf/build.py okf/examples/workshop --map ./map.mjs -o demo
```

Open `demo/index.html`. You should see four cards and three links. For your own wiki, replace `okf/examples/workshop` with its folder and use a new output directory outside the input. Check warnings in `report.json` and keep that report local. The [OKF guide](okf/README.md) explains which files enter the export and how to combine repositories.

The optional [Pages workflow](okf/examples/pages.yml.example) builds the workshop demo. Review the inputs, credentials and destination before enabling it.

### Give an agent the task

For repeated use, [install the standalone skill](docs/install-skill.md) with one prompt. It includes a local copy of the tools. For a single task in this checkout, use the prompt below.

Replace `<path>` with the wiki directory your agent may read.

```text
Use this Meat Map checkout. Read docs/agent-guide.md and okf/README.md.
Build a local map using only my wiki at <path> as input.
Use a fresh output directory outside the wiki. Show me the HTML, article
and link counts, and any unresolved references. Leave the source files
and publishing settings unchanged. Keep the result local.
```

## Check a citation

An agent can [pin and look up an article](docs/agent-guide.md#check-an-exact-edition) in a local Meat Map project. Try the ferry example. The second command should print the original question about the 19:00 crossing.

```sh
node map.mjs pin example question
node map.mjs lookup example ferry/question@128d56a8ff72
```

Both commands only read local files. A pin identifies a revision. Keep a copy of the cited file in the project archive if you need to open it after an edit.

For a claim about a line of code, [cite the file and commit beside the sentence](okf/README.md#cite-a-source-beside-a-claim). With an explicit list of permitted sources, the builder can check the local Git objects and embed the selected lines for offline reading. Readers can expand **Source needed** to see which questions are still open.

## Contribute

[Follow development](https://github.com/insearcher/meatmap-history) to see how experiments shaped the reader, what remains open and how to continue a check.

Try [switching articles on an iPhone](https://github.com/insearcher/meatmap-history/blob/main/wiki/phone-test.md) or look for a [good first issue](https://github.com/insearcher/meatmap/labels/good%20first%20issue). The [contribution guide](CONTRIBUTING.md) explains how to report a result and propose a change.

## Test and rebuild

Run `node --test tests/*.test.mjs` for the reader and CLI. See [local checks and builds](CONTRIBUTING.md#local-checks-and-builds) for converter tests and how to rebuild the template.

## Acknowledgements

Thanks to [@andrw-sh](https://github.com/andrw-sh) for advising on Meat Map.

## License

[MIT](LICENSE) covers the original code, documentation and fictional examples. See the [logo and distribution terms](NOTICE.md), [component origins](docs/provenance.md) and [third-party notices](THIRD_PARTY_NOTICES.txt).

The ferry animation illustrates the fictional example included in the repository. The development map screenshot and the recording of the team review show excerpts from [The story of Meat Map](https://github.com/insearcher/meatmap-history/tree/f57a0929f773ca9aca4f37988d023784a6fe4c81) by insearcher, © 2026, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The reader renders the original text as a graph and articles.
