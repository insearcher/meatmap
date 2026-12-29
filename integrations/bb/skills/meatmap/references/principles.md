# Meat Map reading direction

Follow these rules for every view, including prototypes, BB snapshots and reader exports.

## Review a design before building it

Start a visual or interaction change with a small interactive prototype. If the prototype would take substantial work, first show a static mockup or generated image. Revise it with the project owner before building the prototype.

Let the owner try the prototype and request adjustments. Start production implementation only after the owner approves the prototype. Approval of a still image only settles the visual direction.

## What the reader can rely on

- In a map without a list of topics, when four or more cards share a rank, stack them in a column in a tall window or side panel and put them in a row in a wide one. Run a map with smaller ranks along the longer side. Decide when the map opens, from its topics. If the window has no shape of its own, such as a tab sized by its content, start at the top. In a vertical map each continuation appears below every input. Parallel branches and independent roots can share a row. A chain of five steps needs five rows.
- The arrows next to zoom switch between **Top to bottom** and **Left to right**. A choice made there wins over the window shape. Keep it in this open reader across snapshots. Keep the documents, selected topic, open groups and links intact.
- Every directed edge leaves the bottom of a card and enters the top of the next, or leaves the right and enters the left in horizontal mode. Every bend must advance along the selected axis. This gives the visible arrows an acyclic order.
- Keep that order at every screen width. Fit the camera, pan, or shorten labels. Never wrap a chain into a grid or a snake to make it fit.
- If the first card lists the topics, open the whole map and fold nothing. It opens as a **Star**. The project stands in the middle, topics leave in every direction, and an article stands farther out than what it relies on. The header switches to **Stories**, where a topic is a panel and an article stands to the right of what it relies on. In both, a step that relies on nothing earlier starts a line of its own, and links between topics never move a card. The header also switches to **Tree**, and the rest of this rule describes that drawing. A level then always means "part of", from the project to its areas, its topics and their articles. Topics have no order of dependence, so links between them never move a card. Show those links when the reader points at a card, selects it or highlights a question. Inside a topic an article grows out of the closest article it relies on. A single next step stays in line, and several followers move one step to the right. Never place topics in a grid, because its second row looks like another level. When a row of topics gets too long to read, add areas above them. The rules below on ranks, arrows and direction apply to every other map.
- Open any other map with topics on **Overview**, one card for each topic. **Details** shows the complete graph. A map without topics opens in full. By default, zoom only changes the scale. Keep the same card content, selection and group membership. Only enable automatic folding and abbreviated cards when the reader explicitly chooses **Semantic zoom**. Each source link keeps its original direction, type and identity.
- Dependencies take priority. Reject a grouping that introduces a dependency cycle and keep the last valid view. A context reference that closes a loop can be shown as a dotted line without an arrowhead. Its direction remains available in the document. Never cancel a dependency against a reference in the opposite direction.

### Cards

Keep the title centered between the role and status row and the counters below. Use neutral card faces and put color on the small status badges. Green marks active work, blue an open idea or a pending reply, red a pause, amber a check and a neutral fill a completed item. Completed cards are white in light mode and gray in dark mode. Keep the text and symbol visible. Use two back sheets offset diagonally inside the bounds of each group card. Show a stale input separately from the recorded status. Mark selection with a ring so it preserves the fill.

A cover counts its own article once. Show the most actionable state inside the topic, prioritizing review, active work, pending replies, ideas and pauses. Only show completion for an entirely completed group. Count each available relationship across the group boundary in its original direction. Exclude internal connections and the synthetic entry and exit.

## Before showing a map

Use the shared left-to-right layout for the whole visible graph. For document views and prototypes call `layoutView(spec, graph, metrics)` from `core/overview.mjs` (bundled under `scripts/shared/core` in the skill). Give it the original ordered links and the visible groups. Represent nested folds by their outermost closed groups with disjoint lists of document IDs. Supply the actual card width and horizontal step in pixels when using custom sizes.

Keep the canonical coordinates in snapshots. The reader projects the validated points, ports and routes together for vertical display. Card text stays upright. The camera can translate and scale the result.

Recompute and validate each change of membership. Check all source links, including internal links, and the final coordinates after grouping. For authored flat notes use `flowsRight` and the standard layout fallback. For documents use `viewFlowsRight`. Stop on an invalid result. Preserve the last working snapshot and report the failure.

Test a chain with a shortcut, a fork and join, reciprocal context, a cycle introduced by folding, and reopening the same group. Check both orientations at phone and desktop widths. Verify the actual rendered arrows as well as document navigation.
