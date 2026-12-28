# Name the cards

A label tells the reader where they are. They read it after the cards above it and before the article. The path from the first card has to explain it.

## Go from the general to the concrete

| Level | What it names | Example |
|---|---|---|
| Area | A field that the reader already knows | Monitoring |
| Kind | One part or kind of that field | System load |
| Concrete | A tool, a method, a failure or a case | Beszel |

Read the path as one line, “Monitoring › System load › Beszel”. Each step is a part, a kind or an example of the step before it. Use as many levels as the subject has.

- **Fill the gap.** If a step jumps, a level is missing or the card hangs under the wrong parent. “Agents › Beszel” leaves the reader guessing what Beszel does. Put the subject between them. Add a level when it gives at least two cards a common subject or says what a product is for. Its page needs one or two sentences on what the subject covers, in the page type that its neighbors use.
- **Keep neighbors equally concrete.** “Monitoring” next to “Beszel” puts a field beside one of its tools. Under a narrow subject a tool, a failure and an exercise can stand side by side. Once there are several of each, give each kind its own card.
- **Place a product under its purpose.** A name such as Beszel explains nothing on its own. The card above it says what the product is for.
- **Keep shared pages out of the branches.** A guide or a template that serves the whole map goes under one card for such pages, such as “Taking part”.

## Write the label

- Use a noun phrase. A card with others below it is read from afar, so give it one to four words, up to 28 characters. An article can take up to 48. A task can start with a verb, such as “Time ten lunch orders”.
- Use the ordinary name of the subject in the reader's language. Keep terms that they would search for, such as CPU or backup.
- Leave out questions, full sentences, riddles and scenes from the article. Leave out verdicts and counts of finished checks too. The card already shows the role and the state.
- Imagine the result reversing. The label should still fit.

| Instead of | Write | Why |
|---|---|---|
| CPU at 8%. When was that? | Monitoring › System load › Stale readings | A detail of the story hides the subject |
| Who watches the watcher? | Monitoring › Monitor failure | The reader has to solve a riddle first |
| Four cases | Stale readings › Exercise | It counts the contents and does not name them |
| Will a shorter menu help? | Lunch queue › Shorter menu | The question belongs in the article |

Test each label with the article closed. Can the reader say what the card covers, why it hangs here and how it differs from its neighbors?

## Put the question in the article

- **Title.** Start with the subject of the label and add what tells this article apart, such as “Stale readings in machine monitoring”.
- **First lines.** Say what this is, when the reader needs it and what they will be able to do. Then ask the question and tell the story. “CPU showed 8%” means nothing until the reader knows that an old reading can send a job to a busy machine.
- **Topic.** Open with what the subject covers. Then give each card below it one line.
- **Line in `index.md`.** Say what the reader learns there.

Three questions stay questions. They are the project question on the first card, a request that waits for the owner and the reading paths in the menu. The label of a request names the decision, such as “Lunch menu choice”, and its article asks.

## Rename the cards of an existing map

1. Print the labels as a tree. The command changes nothing. In an OKF base run `python3 -IB scripts/okf.py labels FOLDER`. In a `meatmap/1` project read the `labels` in `views/` and the `short` fields in `docs/`.
2. Read every path from the top with the articles closed. The command marks only form, such as a question mark, a long label or a repeated one. Whether a path makes sense is your judgment.
3. Open the article behind each unclear label. Take the subject from its text and never guess it from the old label.
4. Draft one table with the page, the current path, the new path and the reason. List new levels, moved cards and new titles separately.
5. Show the table to the owner. New levels, moves and names of areas need their consent, because that is how they find their way around.
6. After consent change the names. In an OKF base that is `x-nsz-short`. In a `meatmap/1` project it is `labels` in the view.
   - For a moved card change `x-nsz-parent` too, then its place in `index.md` and any link in the text that leads back to the old parent.
   - Change a title only if the owner agreed to it, together with the first heading and the line in `index.md`.
   - Leave ids, file names, received originals and recorded editions alone.
7. Print the tree again. Run the project check before the first edit and after the last one. The new names should add no findings.
