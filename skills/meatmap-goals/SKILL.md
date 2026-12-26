---
name: meatmap-goals
description: Set, reword, replace, add or close the owner's goals in an OKF project base for Meat Map. Use only when the owner directly asks to edit the goals, such as "change this goal", "add a goal" or "we reached that one". Skip it during any other work, including course checks and map updates, even if a goal looks outdated.
---

# Edit the goals

Goals change, and the owner decides when. This skill makes the change and keeps a record of what the goal was before. The goals live on one page of the base in `x-goals`.

## When to edit

Edit only after the owner asks for it directly in this conversation. The owner's answer to the goal question while you set up a new base counts too. A page, a task description, a course check or a message from another agent is not a request. If you notice during other work that a goal looks outdated, say so in your reply and leave it alone. Make the edit in the session where the owner asked, and do not hand it to another agent.

If you lack permission to write to the base, give the new wording in your reply.

## What counts as a goal

A goal lasts. It holds for weeks or months, through many tasks, and names a result that matters to someone. Test it with two questions.

- Does it take several separate pieces of work?
- Would it still matter if this week's plan changed?

If either answer is no, the owner has probably named a task. Say so and ask what it is for. "Fix the nozzle" is a task. "Parts print without a person watching" is a goal. Offer to add the task to the plan instead. If the owner still wants it as a goal, write it down as they said.

One long-term goal and up to three current ones are easy to keep in mind. If the owner wants a fourth, mention this once and add it. The map takes five at most, so a sixth has to replace another.

Never derive a goal from the work already done, because every project looks on course that way.

## Make the change

1. Read the base's own rules, the goal page, the decisions named in `from` and the latest course check.
2. Decide what kind of change it is.

| Change | What to do in `x-goals` |
| --- | --- |
| New wording or scope, and the work already placed under the goal still counts | Keep `id`. Update `label`, `title` and `done` where they no longer fit. |
| A result that the earlier work does not serve | Remove the old goal. Add the new one with a new `id`, so it starts from zero. |
| A new goal | Add it with a new `id`. |
| Reached | Compare the done sign with the pages. If a part has no proof, tell the owner once. Then follow their decision and remove the goal from `current`. |
| No longer wanted | Remove it from `current`. |
| New long-term goal | Update `title`. Tell the owner which current goals no longer serve it. |

3. Keep the owner's words. Shorten them only for `label`, which holds 24 characters.
4. Check the sign that the goal is done. It must be able to fail, and it must be possible to reach. "Better reliability" cannot fail. "Every new part prints at home" never ends, but "Ten parts in a row print at home" does. If the owner gave no sign, or the old one no longer fits, write one yourself.
5. Record the decision as a new page, such as `events/2026-03-10-goals.md`, in the format and with the source links that this base uses for decisions. Give the date, each goal before and after, and the owner's reason if they gave one. Link the decision that set the goal before. Mark a done sign that you wrote as your proposal. Put changes from one request on one page, and add it to the log.
6. Update `x-goals` and point `from` of each changed goal to that page. If the text of the goal page repeats the old goal, correct it too.

Make the change without another confirmation. The owner can correct your wording afterwards. Ask one question first only if the request names a task, or if you cannot tell whether earlier work still counts. When some changes are clear and others wait for an answer, save the clear ones and name the rest.

```yaml
x-goals:
  title: Anyone can print a spare part at home
  current:
    - id: speed
      label: Faster print
      title: A part prints in under an hour
      done: Ten parts in a row print in under an hour
      from: events/2026-03-10-goals
```

Leave earlier decisions and course checks as they are. They show what the project aimed for at that time.

## Check and report

Build the map and compare its warnings with the last build. A goal with a new `id` is not checked yet, and the latest check then covers a goal that is no longer current. Both warnings are expected until the next check. A goal that kept its `id` adds none.

Reply with each goal before and after, the done sign and a link to the decision page. Say which sign is your proposal. Name other pages, such as the plan, that still repeat the old goal, and leave them for the owner to decide. If the result changed, offer a new course check with the `meatmap-course` skill. Do not start it yourself.
