# Contributing to Meat Map

A short report about where you lost your place on the map is useful even if you have no code to submit. Start with the [live development map](https://insearcher.github.io/meatmap-history/) or the [offline ferry example](README.md#open-the-example).

## Try a first contribution

- **On an iPhone**, [switch between two articles](https://github.com/insearcher/meatmap-history/blob/main/wiki/phone-test.md) and check which card is selected when you return to the map. Include the phone model, browser and OS version. Distinguish a real phone from browser emulation.
- **With a terminal**, follow the [workshop example](okf/README.md). Check whether the graph changes when you change the input. If an instruction was hard to follow, suggest clearer wording and tell us what you actually ran.
- **With a coding agent**, try the [wiki prompt](README.md#give-an-agent-the-task) on the bundled workshop. Note where the agent needed help and what it could verify independently.

[Search existing issues](https://github.com/insearcher/meatmap/issues?q=is%3Aissue) and [pull requests](https://github.com/insearcher/meatmap/pulls?q=is%3Apr) first. Add results to a matching discussion or [open an issue](https://github.com/insearcher/meatmap/issues/new/choose). For a larger change, describe the problem and a small example before building it.

## Choose a repository

| Change | Destination |
| --- | --- |
| Reader, CLI, converter, examples, bug reports and product documentation | [insearcher/meatmap](https://github.com/insearcher/meatmap) |
| Account of an experiment, the evidence for a decision or a question for the next contributor | [insearcher/meatmap-history](https://github.com/insearcher/meatmap-history#work-in-progress) |

A report here is enough to get started. If the work also changes a conclusion in History, link the two changes. Include the exact version you tried, the steps, the observation and what remains uncertain.

Write project documentation, UI strings, examples and release notes in English. A map can contain documents in any language. Keep the original language of user inputs.

## Local checks and builds

Start at the repository root with Node.js 22 or later. These checks use the shipped template and require no package install.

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

### Rebuild the reader

For changes to the bundled reader, edit the sources in `src/`. With Bun and esbuild 0.28.2 on PATH, run the following in a development copy.

```sh
bun install --frozen-lockfile --ignore-scripts
node build.mjs
node --test tests/*.test.mjs
```

The build regenerates `viewer.html` and `THIRD_PARTY_NOTICES.txt`. Review the changes, keep the embedded notices and include updated outputs with the source change. Documentation edits alone need no rebuild.

## Propose a change

1. Fork the repository, create a branch from `main` and keep the change focused on one task.
2. Reproduce the problem with a bundled example or a small fictional input. Add a regression test when practical.
3. Run the relevant checks above. Report any skipped checks, including device tests you could only emulate.
4. Open a pull request against `main` from your fork. Describe the behavior before and after the change. If an agent helped, explain what it did and which results you checked yourself.

**Review what you share.** An HTML export embeds article text and links, even inside folded groups. Keep private maps, credentials, conversation logs, `report.json` and machine-specific paths out of issues and commits. Prefer a small public example. See the [distribution terms](NOTICE.md) before including other people's work.
