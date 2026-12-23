# Review an OpenSpec change offline

Would you accept a patch that moved Codex skills back to `.codex/skills/`? An archived requirement shares its heading with the maintained one. Check which version agrees with the code and what you'd still need to verify before migrating.

[Explore the grouped map](https://insearcher.github.io/meatmap-history/demos/openspec.html#article/corpus/?section=find-a-topic&question=explore) · [Go to the patch](https://insearcher.github.io/meatmap-history/demos/openspec.html#article/patch/?section=your-review&question=codex) · [Read the experiment](https://github.com/insearcher/meatmap-history/blob/main/wiki/openspec-review.md)

## Rebuild locally

Run these commands from the Meat Map root with Python 3.10+ and Node.js 22+. Use fresh output names. The data comes with the example, so you can run it offline without installing packages.

```sh
python3 -IB examples/openspec/build.py case-study route
node map.mjs check case-study
node map.mjs render case-study openspec.html
node okf/check-layout.mjs ./map.mjs openspec.html
```

Expect 51 articles, 54 links and an empty review queue. Open `openspec.html`, choose **Overview** and enter **OpenSpec · 664 files**. To start at the question, append `#article/patch/?section=your-review&question=codex` to the file address.

## Coverage

The [OpenSpec snapshot](https://github.com/Fission-AI/OpenSpec/tree/cbd4eddfba9997ad58bdc51c69b3f1d39013a239/openspec) contains 664 Markdown paths. The index lists each path, file size and Git blob ID. Five files supply selected Markdown excerpts. The other 659 contribute links and metadata. One configuration line and the summaries of [PR 1511](https://github.com/Fission-AI/OpenSpec/pull/1511) and [PR 2128](https://github.com/Fission-AI/OpenSpec/pull/2128) are separate. Opening GitHub links requires a connection.

An editor chose the question, evidence, groupings and explanation for each link. The script checks the digest of the bundled data and writes ordinary Meat Map articles. A text search may be the shortest way to find the setting in the configuration. The map also records how it changed and which checks remain.

The proposed patch is an exercise. This independent example implies no endorsement. Prepared with AI assistance. OpenSpec data and excerpts © 2025 FISSION AI INC, [MIT](LICENSE-OpenSpec.txt). Retain that notice when redistributing the example.
