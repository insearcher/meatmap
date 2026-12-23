# Meat Map

Meat Map turns a folder of Markdown articles into a single interactive HTML file. Follow a decision back to its inputs, read the articles and inspect the links between them.

**[Map your Wiki](#build-a-map-from-your-wiki)** · [Agent instructions](docs/agent-guide.md) · [Combine repositories](okf/README.md#combine-repositories) · [Pages template](okf/examples/pages.yml.example)

[Follow development](https://github.com/insearcher/meatmap-history) to see how experiments shaped the reader, what remains open and how to continue a check.

## Open the example

Download the repository ZIP from the Code menu, extract it and open **[viewer.html](viewer.html)** in a modern browser. It works offline without a server or a package install. The example asks whether a harbour should add a Saturday ferry.

1. Select **Run four Saturday trips** and follow its incoming link to the estimate. On a phone, tap a card to preview the article, then tap **Read**.
2. Return to the map and choose **Overview** to fold the two estimates into one card. Choose **Details** to reopen the full map.
3. Use the map menu to find a topic or the question picker to highlight the cost calculation.

Use the left button in the header to open the contents and the right button to read the selected article. Both panels slide in and make room beside the map. At widths of 1040 pixels or more, you can keep both panels open. In a narrower window, opening one closes the other. Press **Esc** to close a panel.

## Export a map

From the repository root, use Node.js 22 or later. These commands use only Node and the included template.

```sh
node map.mjs check example
node map.mjs render example ferry.html
```

Open `ferry.html` in your browser. Keep `viewer.html` beside `map.mjs` for future exports. Replace `example` with a project folder and choose a separate output file. Rendering again can replace a previous export.

To make a map, copy [example/](example/), edit `project.md` and the articles in `docs/`, then adjust `views/main.md`. Each article has a stable ID. A link on the receiving article names its input in `from`. See the [agent guide](docs/agent-guide.md) for a minimal article, source links and machine-readable checks.

**Review every article before sharing.** An export includes the current texts, names, source addresses and links, even inside folded groups. Opening an external link requires access to the original. The viewer does not grant that access.

## Check a citation

An agent can [pin and look up an article](docs/agent-guide.md#check-an-exact-edition) in a local Meat Map project. Try the ferry example. The second command should print the original question about the 19:00 crossing.

```sh
node map.mjs pin example question
node map.mjs lookup example ferry/question@128d56a8ff72
```

Both commands only read local files. A pin identifies a revision. Keep a copy of the cited file in the project archive if you need to open it after an edit.

## Build a map from your Wiki

Use Node.js 22+, Python 3.10+ and PyYAML in the selected Python environment. Run this local example from the repository root.

```sh
python3 -IB okf/build.py okf/examples/workshop --map ./map.mjs -o demo
```

Open `demo/index.html`. For your own Wiki, replace `okf/examples/workshop` with the path to its Markdown folder and use a new output directory outside the input. The [OKF guide](okf/README.md) lists the supported subset of OKF 0.3, the files included and the steps for combining repositories.

Or give your agent this task.

> Use this checkout of Meat Map to build a local map of my Wiki at <path>. Read docs/agent-guide.md and okf/README.md. Use only that folder. Show me the HTML, how many articles and links it contains and any unresolved references. Leave the original files and publishing settings unchanged.

The optional [Pages workflow](okf/examples/pages.yml.example) builds the workshop demo. Review the inputs, credentials and destination before enabling it.

## Test and rebuild

Write interface text, examples, documentation and release notes in English. Keep the same language in the published project history, including navigation, link titles and the exported HTML. Documents you load into the reader can use any language.

Run `node --test tests/*.test.mjs` to test the viewer. To rebuild the template from source, use a development copy with the packages pinned in `bun.lock` and esbuild 0.28.2 on PATH. With Bun available, run `bun install --frozen-lockfile --ignore-scripts` to populate a flat `node_modules` tree, then `node build.mjs`. The build recreates `viewer.html` and `THIRD_PARTY_NOTICES.txt`.

## License

[MIT](LICENSE) covers the original code, documentation and fictional examples. See the [logo and distribution terms](NOTICE.md), [component origins](docs/provenance.md) and [third-party notices](THIRD_PARTY_NOTICES.txt).
