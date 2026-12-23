# Use Meat Map with an agent

Use a trusted checkout or extracted source archive of [insearcher/meatmap](https://github.com/insearcher/meatmap) containing `scripts/install-skill.mjs`. The client needs access to a local filesystem and Node.js 22+. Mapping an OKF wiki also requires Python 3.10+ and PyYAML. The installer uses the supplied reader and copies a fixed set of files. It does not fetch packages or change the project's sources.

## Give your agent one prompt

Replace `<client>` with `codex`, `claude` or `bb`. Supply the input folder and an output path outside it. To try the skill without your data, use the bundled `okf/examples/workshop` as input.

```text
Use my local source copy of https://github.com/insearcher/meatmap.
If you cannot find scripts/install-skill.mjs there, stop and ask for the folder.
Read docs/install-skill.md.
Preview the meatmap-offline installation for <client> and show me its destination.
If I approve, install only that skill, then use its SKILL.md to map <input> to <output>.
Keep the inputs unchanged and work offline. Report the HTML, article and link counts,
and any unresolved references. Do not publish or change other settings.
```

## Install for one client

From the repository root, choose the client on the machine that runs the agent.

| Client | Preview command | Destination |
| --- | --- | --- |
| Codex | `node scripts/install-skill.mjs codex` | `~/.agents/skills/meatmap-offline` |
| Claude Code | `node scripts/install-skill.mjs claude` | `~/.claude/skills/meatmap-offline` |
| BB | `node scripts/install-skill.mjs bb` | `~/.bb/skills/meatmap-offline` |

Preview writes nothing. Add `--apply` to the chosen command to install. A repeat reports `unchanged` if the files match. A different existing installation stops the command. Inspect it before deciding how to update it.

Start a new session if your client caches its skill list. Ask for `meatmap-offline` by name. To try it now, point the agent to the installed `SKILL.md` and ask it to map the bundled `runtime/okf/examples/workshop` into a fresh output directory. Expect `index.html`, four articles and three links. The HTML works by itself. Keep `report.json` local.

The installed copy includes the runtime and can work after you move the checkout. Copying just the source skill directory omits the runtime. In BB, the standalone skill runs independently of the project side panel. No plugin install or reload is needed.
