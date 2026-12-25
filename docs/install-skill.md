# Use Meat Map with an agent

Start with a trusted checkout or unpacked source archive of [insearcher/meatmap](https://github.com/insearcher/meatmap). Check that it contains `scripts/install-skill.mjs`. Your client needs access to a local filesystem and Node.js 22+. To map an OKF wiki, you also need Python 3.10+ and PyYAML.

The installer uses the supplied reader and copies a fixed set of files. It does not fetch packages or change the project's sources.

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

On the machine that runs the agent, go to the repository root and run the preview command for your client.

| Client | Preview command | Destination |
| --- | --- | --- |
| Codex | `node scripts/install-skill.mjs codex` | `~/.agents/skills/meatmap-offline` |
| Claude Code | `node scripts/install-skill.mjs claude` | `~/.claude/skills/meatmap-offline` |
| BB | `node scripts/install-skill.mjs bb` | `~/.bb/skills/meatmap-offline` |

The preview writes nothing. Add `--apply` to install. On a repeat run, the installer reports `unchanged` if the files match. It stops if an existing installation differs. Inspect it before deciding how to update it.

If your client caches its skill list, start a new session. Ask for `meatmap-offline` by name.

To test the skill, point the agent to the installed `SKILL.md` and ask it to map the bundled `runtime/okf/examples/workshop` into a fresh output directory. You should get `index.html` with four articles and three links. The HTML works on its own. Keep `report.json` local.

The installed skill includes its runtime, so it still works if you move the checkout. Copying just the source skill directory leaves out the runtime. In BB, the standalone skill runs independently of the project side panel. You don't need to install or reload a plugin. For a live map in that panel, see the [BB plugin](../integrations/bb/README.md).
