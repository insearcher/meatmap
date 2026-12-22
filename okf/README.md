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
