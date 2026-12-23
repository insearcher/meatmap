# Working on Meat Map

Read [CONTRIBUTING.md](CONTRIBUTING.md) before changing the product. For a request to map someone's documents, start with [the agent guide](docs/agent-guide.md).

- Check local edits first and preserve unrelated work. Keep project text, examples and UI labels in English. Preserve the language of input documents.
- Use only approved inputs. Keep private maps, reports and local paths out of commits. An HTML export embeds article text, including folded groups.
- Edit the sources under `src/` for reader changes. Run `node build.mjs` as described in CONTRIBUTING.md to regenerate `viewer.html` and the notices. Avoid hand edits to generated files.
- Run `node --test tests/*.test.mjs` for the reader and CLI. Run `python3 -IB okf/tests/run.py --map ./map.mjs` for the converter. For UI changes, try the interaction in a browser.
- Report what you changed, what you checked and what remains unverified. Ask the owner before publishing or contacting others.
