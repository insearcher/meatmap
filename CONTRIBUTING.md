# Contributing to Meat Map

A short report about where you lost your place on the map is useful even if you have no code to submit. Start with the [live development map](https://insearcher.github.io/meatmap-history/) or the [offline ferry example](README.md#open-the-example).

## Try a first contribution

- **On an iPhone**, [switch between two articles](https://github.com/insearcher/meatmap-history/blob/main/wiki/phone-test.md) and check which card is selected when you return to the map. Include the phone model, browser and OS version. Say whether you used a real phone or browser emulation.
- **With a terminal**, follow the [workshop example](okf/README.md). Change the input and see whether the graph changes too. If an instruction was hard to follow, suggest clearer wording and tell us what you actually ran.
- **With a coding agent**, try the [handoff prompt](README.md#give-an-agent-the-task). Replace `<approved files>` with `okf/examples/workshop/wiki/` and `<question>` with “whether we can start printing the batch now”. Note where the agent needed help and what it could verify independently.

[Search existing issues](https://github.com/insearcher/meatmap/issues?q=is%3Aissue) and [pull requests](https://github.com/insearcher/meatmap/pulls?q=is%3Apr) first. Add results to a matching discussion or [open an issue](https://github.com/insearcher/meatmap/issues/new/choose). If you're planning a larger change, describe the problem and give a small example before you start.

## Choose a repository

| Change | Destination |
| --- | --- |
| Reader, CLI, converter, BB plugin, examples, bug reports and product documentation | [insearcher/meatmap](https://github.com/insearcher/meatmap) |
| Account of an experiment, the evidence for a decision or a question for the next contributor | [insearcher/meatmap-history](https://github.com/insearcher/meatmap-history#work-in-progress) |

A report here is enough to get started. Include the exact version you tried, the steps you took, what you saw and what you're still unsure about. If your work also changes a conclusion in History, link the two changes.

Write project documentation, UI strings, examples and release notes in English. A map can contain documents in any language. Keep the original language of user inputs.

## Local checks and builds

Run these checks from the repository root with Node.js 22 or later. They use the shipped template, so you don't need to install packages.

```sh
node --test tests/*.test.mjs
node map.mjs check example
node map.mjs render example ferry.html
```

Open `ferry.html` in a browser. Select **Run four Saturday trips**, read the article and return to the map. For a UI change, repeat the interaction in both a narrow and a wide window. Note the sizes you checked.

For converter changes, use Python 3.10+ with PyYAML installed in the selected environment.

```sh
python3 -IB okf/tests/run.py --map ./map.mjs
```

The converter suite uses temporary folders and local examples. The [OKF guide](okf/README.md) explains the supported input format and its limits.

### Check the BB plugin

The [plugin](integrations/bb/README.md) keeps its own code and tests in `integrations/bb/`. Its agent helper needs no packages, so start there.

```sh
node --test integrations/bb/tests/*.test.mjs
```

The panel tests run in a simulated browser and need the plugin's development packages. The OKF tests also need Python 3 with PyYAML.

```sh
cd integrations/bb
npm ci --ignore-scripts
npm run typecheck
npm test
```

With BB installed, `bb plugin build` checks the bundle that BB would run. Say in the pull request whether you tried the change in BB itself.

### Rebuild the reader

To change the bundled reader, edit the sources in `src/`. The parts that only work inside BB are in `src/bb/`. Run these commands in a development copy with Bun and esbuild 0.28.2 on PATH.

```sh
bun install --frozen-lockfile --ignore-scripts
node build.mjs
node --test tests/*.test.mjs
```

The build regenerates `viewer.html`, `THIRD_PARTY_NOTICES.txt` and the files that the BB plugin carries. The plugin has to work on its own, so it includes copies of the shared modules, the converter and the goal skills. Edit the originals and rebuild. A test fails if a copy is stale. Review the changes, keep the embedded notices and include updated outputs with the source change. Documentation edits alone need no rebuild.

## Propose a change

1. Fork the repository, create a branch from `main` and keep the change focused on one task.
2. Reproduce the problem with a bundled example or a small fictional input. Add a regression test when practical.
3. Run the relevant checks above. List any checks you skipped and say which device tests you could only emulate.
4. Open a pull request against `main` from your fork. Describe the behavior before and after the change. If an agent helped, explain what it did and which results you checked yourself.

**Review what you share.** An HTML export embeds article text and links, even inside folded groups. Keep private maps, credentials, conversation logs, `report.json` and machine-specific paths out of issues and commits. Prefer a small public example. See the [distribution terms](NOTICE.md) before including other people's work.
