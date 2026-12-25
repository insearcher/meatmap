# What ships with the viewer

## Example and artwork

The [Saturday ferry](../example/) is an original exercise created for this viewer with help from a coding agent. All roles, figures and outcomes are fictional. The example uses no external source documents. It contains five articles, one view definition and a project description. The full and folded views share the same five links.

The HTML embeds the [wordmark](../brand/mm.svg) and [favicon](../brand/mm-icon.svg) from the D2 design. The [distribution notice](../NOTICE.md) covers use with the viewer and maps.

## Code and dependencies

The standalone reader derives from Meat Map v0.4.0-alpha.13 and includes the mobile article sheet. The viewer template includes the demo, JavaScript, styles, icons, embedded Inter fonts and third-party notices. Rendering a new map replaces the example data.

The [BB plugin](../integrations/bb/) began in the same project and moved here in December 2026. Its reader page bundles the same packages and carries the same notices. The plugin also uses Marked and [Zod](../integrations/bb/ZOD-LICENSE.txt), which BB installs with it, and adapts parts of the [BB shared UI](../integrations/bb/BB-UI-LICENSE.txt). Both are MIT.

The repository also includes the OKF converter and two fictional examples, a print workshop and a linked catalog.

[THIRD_PARTY_NOTICES.txt](../THIRD_PARTY_NOTICES.txt) contains the package notices and the [shared UI notice](../licenses/shared-ui.txt). Each HTML export carries the MIT license, distribution notice and third-party credits in the `notices` element. The table summarizes the package metadata. For the complete terms and credits, see the notices.

| Component | Terms listed by the package or source |
| --- | --- |
| React, React DOM, Scheduler, use-sync-external-store | MIT |
| React Flow, xyflow system, classcat, Zustand | MIT |
| d3-color, dispatch, drag, interpolate, selection, timer, transition and zoom | ISC |
| d3-ease | BSD-3-Clause |
| js-tokens, loose-envify | MIT |
| Marked | MIT, with additional Markdown credits and terms in its license file |
| Lucide React | ISC, with attribution for the Feather portions under MIT |
| Inter from Fontsource | SIL Open Font License 1.1 |
| Shared UI styles | MIT |

The [lockfile](../bun.lock) pins 28 packages. The [notice generator](../scripts/credits.mjs) collects 22 package files plus the shared UI notice. Six development-only TypeScript declaration packages are omitted from the browser bundle. The archive excludes the package installation tree and the executables for Node.js, Bun and esbuild.
