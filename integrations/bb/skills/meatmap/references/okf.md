# Keep a project base in OKF

New projects start here. A base is a Git folder of Markdown pages. Topics say where the work stands today. Events record one step each. The map is built from these pages, so nobody draws it. It is always open as a whole, with the topics in a row and the events of each topic below it.

| Path | What it holds | When it changes |
| --- | --- | --- |
| `wiki/topics/start.md` | The question behind the project, its overall state and the owner's goals | After steps that change the overall state. The goals change only through the `meatmap-goals` skill |
| `wiki/topics/<id>.md` | Where one line of work stands today | After every event in it |
| `wiki/events/DATE-<id>.md` | One step, such as a task, a report or a decision | Only its `x-work-state`. A correction is a new event |
| `wiki/index.md` | The topics in reading order | When a topic is added, renamed or moved |
| `map.json` | Where the pages are and that topics hold their events | Rarely |

## Start a base

1. Agree on the project question, the folder, the private repository, who may read it and who writes.
2. Ask the owner for the goals. What should be true in a few months? Which one to three results matter now, and how will they know each one is reached? If they prefer to decide later, continue without goals and say that the map has no goal button until then.
3. Create the base in a new or empty folder. Run the command from the skill directory. The script needs Python 3 with PyYAML and Node.js 22+.

```sh
python3 -IB scripts/okf.py init /work/cafe-memory --title "Cafe" --goal "How can we shorten the lunch queue?" --by "Cafe coordinator"
```

4. Record the owner's answer with the `meatmap-goals` skill. Keep their words and mark a done sign that you wrote as your proposal.
5. Create the first two or three topics from the work you know about and list them in `wiki/index.md`. A topic is a line of work that takes several steps and that the owner would look for by name, such as "Shorter menu" or "Suppliers". Avoid "Reports", "Week 1" and "Other".
6. Check the base, make the first commit and [connect it](project.md#connect-without-editing-the-code-project) with `--local --okf`. Open the tab and confirm that every event hangs below its topic.

## Record a step

Create `wiki/events/2026-03-02-speed.md`. The date is the UTC date in `generated.at`, and the rest of the name is `x-id`. Take the time from `date -u +%Y-%m-%dT%H:%M:%SZ` when you write the page.

```md
---
type: "report"
title: "Lunch service time by menu length"
x-id: "speed"
x-nsz-short: "Lunch service time"
x-nsz-parent: "menu"
x-editor: "Timing team"
x-work-state: "done"
generated: {"by": "agent:timing", "at": "2026-03-02T14:20:00Z"}
x-evidence:
  - {"target": "events/2026-03-01-trial", "role": "answers", "reason": "The trial asked whether a shorter menu could reduce the queue."}
x-materials:
  - {"kind": "report", "label": "Timing results", "ref": "@thread:thr_example#msg=42"}
---
# Lunch service time by menu length

A long menu can slow the kitchen down. How much time does a shorter one save? We timed ten orders with each menu during lunch. Median service time fell from eight minutes to six. We did not measure how long people waited in line.
```

- `type` is `task`, `report`, `decision`, `question`, `idea` or `synthesis`. Only an explicit choice by the owner is a `decision`.
- `x-nsz-parent` is the `x-id` of the topic. Every event needs one. If no topic fits, add a topic first.
- `x-evidence` draws the arrows. Name the earlier page, its `role` and a reason that makes sense without the chat. Choose `answers`, `follows`, `input`, `reviews`, `supports`, `opposes` or `disputes`. Leave out links to the event's own topic, because the topic already holds it.
- `x-work-state` is `active`, `done`, `me` (waiting for the owner), `them` (waiting for others), `pause`, `cancel` or `idea`. When a task ends, change its state and write the result as a separate event.
- Put BB addresses only in `x-materials`. Mention the label in the text.
- Keep the full report. Name the card by [the naming rules](labels.md) and write the article by [the writing rules](documents.md#read-a-branch-without-the-chat).

## Bring the topic up to date

A topic is an overview with `type: "synthesis"`. A reader should understand the state of this work from it alone. Start with where things stand, then what was learned, what is open and who acts next. Link the events that support each point.

```md
---
type: "synthesis"
title: "Shorter lunch menu"
x-id: "menu"
x-nsz-short: "Shorter menu"
x-editor: "Cafe coordinator"
x-work-state: "me"
generated: {"by": "agent:coordinator", "at": "2026-03-02T15:00:00Z"}
x-through: "2026-03-02T14:20:00Z"
---
# Shorter lunch menu

A shorter menu may cut the lunch queue. Service is two minutes faster with the shorter menu ([timing](../events/2026-03-02-speed.md)). The owner decides whether to run a lunch trial.
```

`x-through` is the time of the latest event that the topic takes into account. Rewrite the text first and move `x-through` after that. The goal page sums up every topic, so its `x-through` covers all events. Add each new topic to `wiki/index.md` as a list item with a link and one sentence about it. A topic gets its own branch on the map once it has two events.

`x-nsz-short` is the name on the card. Place the topic so that its path goes [from the general to the concrete](labels.md#go-from-the-general-to-the-concrete). A topic can hang under another topic through `x-nsz-parent`.

Split a topic when its events answer different questions. Move an event by changing its `x-nsz-parent`.

## Put areas above many topics

Up to seven topics read well in one row. Beyond that, suggest areas to the owner, such as "Sources of orders" above "Newspapers", "Games" and "Printing". An area joins topics that serve one purpose. Change this top level only with the owner's consent, because it is how they find their way around.

An area is one more page in `wiki/topics/` with `type: "synthesis"`. Add its `x-id` as `x-nsz-parent` to each of its topics. Events stay with their topics. In `wiki/index.md` list the area before its topics.

Give the area a conclusion of its own. Say how this direction is going across its topics and what comes next. Its `x-through` covers the events of all its topics. If there is nothing to say beyond the list of topics, leave the area out.

## Check and commit

```sh
python3 -IB scripts/okf.py check /work/cafe-memory
```

Read the names on the cards as a tree with `python3 -IB scripts/okf.py labels /work/cafe-memory`.

The check builds the map in a temporary folder. It names events without a topic, topics and areas that lag behind their events, wrong file names, broken links and BB addresses in the text. Fix the findings before you commit. Exit 2 means findings and exit 1 means that the map cannot be built.

The tab shows the last local commit, so commit each finished step with its topic. Commit and push only within the permissions you have. Stage files by name.

## Move an older project

A `meatmap/1` project with `project.md` and `docs/` keeps working. Move it only when the owner asks, with one writer and a clean commit to return to. Keep every page's id, text, author and links. Living pages such as a journal or a plan become topics, the rest become events. Compare the page and link counts before and after, then reconnect the tab with `--okf`.
