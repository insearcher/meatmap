import { check, fields, id as validId, text } from '../shared/core/fields.mjs';
import { readingPaths } from '../shared/core/reading-paths.mjs';
import { evidenceGraph } from './paths.mjs';

const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const canonical = s => s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

function shorten(value, limit) {
  if (value.length <= limit) return value;
  const prefix = value.slice(0, limit - 1).replace(/[\uD800-\uDBFF]$/, '');
  const boundary = prefix.lastIndexOf(' ');
  return (boundary >= limit / 2 ? prefix.slice(0, boundary) : prefix) + '…';
}

// Invert only simple English observations. Keep exact questions in their
// original language. A local editor can replace either label independently
// of the graph, including for languages that need different inflections.
function wording(focus, result = focus) {
  for (const article of [focus, result]) {
    const title = article.title.trim().replace(/\s+/gu, ' ');
    if (title.length <= 200 && /[?？]$/u.test(title))
      return { title, source: article.id, method: 'heading' };
  }
  const observation = result.title.trim().replace(/\s+/gu, ' ').replace(/\.$/, '');
  const simple = /^(The [a-z][a-z-]*(?: [a-z][a-z-]*){0,4}?) (was|were|is|are|has|have|can|will) ([^.!?;]+)$/u.exec(observation);
  if (simple && observation.length < 200 && !/\b(which|that|when|who|if|and|or)\b/u.test(observation)) {
    const [, subject, aux, predicate] = simple;
    const title = aux[0].toUpperCase() + aux.slice(1) + ' ' + subject.toLowerCase() + ' ' + predicate + '?';
    return { title, source: result.id, method: 'observation' };
  }
  const name = shorten(focus.title.trim().replace(/\s+/gu, ' ').replace(/\.$/, ''), 155);
  return { title: 'What did we learn from “' + name + '”?', tag: shorten(name, 32),
    source: focus.id, method: 'template' };
}

// Collect the recorded checks before considering wording or rank.
function collect(articles, links, by, skip) {
  const out = evidenceGraph(articles, links);
  const incoming = new Map(articles.map(a => [a.id, []]));
  for (const next of out.values()) for (const arc of next.values()) incoming.get(arc.b).push(arc);
  const has = (arc, rel) => arc.indices.some(i => links[i].rel === rel);
  const choices = [];
  const current = (id) => (by.get(id).freshness ?? 'current') === 'current';
  const historical = e => e.indices.some(i =>
    links[i].edition && links[i].edition !== by.get(e.a).revision);

  for (const task of articles) {
    // A standalone recap can give the reader a starting point even when
    // there was no explicit assignment. Keep the inputs independent.
    if (task.kind === 'synthesis') {
      const inputs = incoming.get(task.id).filter(e => e.required);
      if (inputs.length < 2 || incoming.get(task.id).some(e => has(e, 'reviews'))) continue;
      const members = [...inputs.map(e => e.a).sort(), task.id];
      if (inputs.some(e => !current(e.a) || historical(e)) || !current(task.id)) {
        skip(task.id, 'outdated-source', members);
        continue;
      }
      choices.push({ id: task.id, ...wording(task), members, score: 2, family: task.id,
        edges: inputs.flatMap(e => e.indices).sort((a, b) => a - b) });
      continue;
    }
    if (task.kind !== 'task' && task.kind !== 'question') continue;
    const resultLinks = [...out.get(task.id).values()].filter(e =>
      ['report', 'synthesis', 'decision'].includes(by.get(e.b).kind) &&
      (has(e, 'answers') || has(e, 'checks') || e.required));
    const answers = resultLinks.filter(e => has(e, 'answers'));
    const matches = answers.length ? answers : resultLinks;
    const parents = incoming.get(task.id).filter(e =>
      ['decision', 'question'].includes(by.get(e.a).kind) && (has(e, 'requests') || e.required));
    const requests = parents.filter(e => has(e, 'requests'));
    const origins = requests.length ? requests : parents;
    const involved = [...origins.map(e => e.a), task.id, ...matches.map(e => e.b)];
    if (matches.length !== 1) {
      skip(task.id, matches.length ? 'several-results' : 'no-linked-result', involved);
      continue;
    }
    const answer = matches[0], result = by.get(answer.b);
    const reviews = [...out.get(result.id).values()].filter(e => has(e, 'reviews') &&
      ['synthesis', 'decision', 'report'].includes(by.get(e.b).kind));
    // Multiple reviews can disagree. Include a joint result only if unique.
    let summary = reviews.length === 1 ? reviews[0] : null;
    if (reviews.length > 1) skip(task.id, 'several-reviews', [...involved, ...reviews.map(e => e.b)]);
    // A changed input can invalidate the joint conclusion without invalidating
    // either check. Keep current answers readable up to the last verified step.
    if (summary && (!current(summary.b) || historical(summary))) {
      skip(summary.b, 'outdated-source', [...involved, summary.b]);
      summary = null;
    }
    if (origins.length > 1 && requests.length) {
      skip(task.id, 'several-requests', involved);
      continue;
    }
    // A common release can implement independent decisions. Keep each
    // decision as its own focus and keep the shared task and result intact.
    for (const origin of origins.length ? origins : [null]) {
      const focus = origins.length > 1 ? by.get(origin.a) : task;
      const arcs = [origin, answer, summary].filter(Boolean);
      const members = [arcs[0].a, ...arcs.map(e => e.b)];
      if (arcs.some(historical) || members.some(id => !current(id))) {
        skip(focus.id, 'outdated-source', members);
        continue;
      }
      // A shared outcome cannot distinguish the decisions that led to it.
      const separate = origins.length > 1;
      const wordingPlan = separate ? wording(focus) : wording(focus, result);
      const score = Number(has(answer, 'answers')) + Number(!!summary) + Number(!!origin);
      const edges = arcs.flatMap(e => e.indices).sort((a, b) => a - b);
      choices.push({ id: focus.id, ...wordingPlan, members, edges, score, family: origin?.a ?? task.id,
        result: separate ? undefined : result });
    }
  }

  // Competing evidence for a single focus needs review. No array-order
  // tiebreaker may silently select a different outcome for the same question.
  const unique = [];
  for (const rows of Object.values(Object.groupBy(choices, c => c.id))) {
    if (rows.length === 1) unique.push(rows[0]);
    else skip(rows[0].id, 'several-paths', rows.flatMap(c => c.members));
  }
  // Two assignments can ask the same broad question. Prefer the narrower
  // observations only when every branch supplies a distinct one.
  for (const rows of Object.values(Object.groupBy(unique, c => canonical(c.title)))) {
    if (rows.length < 2 || rows.some(c => !c.result)) continue;
    const alternatives = rows.map(c => wording(c.result));
    if (alternatives.some(a => a.method === 'template') ||
        new Set(alternatives.map(a => canonical(a.title))).size !== rows.length) continue;
    rows.forEach((c, i) => Object.assign(c, alternatives[i], { tag: undefined }));
  }
  return unique;
}

function rank(unique) {
  // Keep checks with both ends in common next to one another. A request
  // without a shared conclusion gets one slot before its siblings.
  const families = new Map();
  const branches = Object.groupBy(unique.filter(c => c.members.length === 4 && c.score === 3),
    c => JSON.stringify([c.family, c.members.at(-1)]));
  for (const group of Object.values(branches)) {
    if (group.length > 1) for (const c of group) c.paired = true;
  }
  const order = (a, b) => Number(!!b.paired) - Number(!!a.paired) ||
    b.score - a.score || compare(a.family, b.family) || compare(a.id, b.id);
  unique.sort(order);
  for (const c of unique) {
    c.position = c.paired ? 0 : families.get(c.family) ?? 0;
    families.set(c.family, c.position + 1);
  }
  return unique.sort((a, b) => a.position - b.position || order(a, b));
}

// Distinct tasks can share a request, a synthesis, or both. Never combine
// them because they use the same words or serve the same goal.
export function proposeQuestions({ articles, links, around, limit = 8, labels = [] }) {
  check(Number.isInteger(limit) && limit >= 1 && limit <= 32, 'Expected 1 to 32 questions');
  const by = new Map(articles.map(a => [a.id, a]));
  for (const a of articles) check(validId(a.id) && text(a.title), 'Expected a named article');
  check(around === undefined || by.has(around), 'Unknown article for question preview');
  const issues = new Map();
  const skip = (id, reason, involved) => {
    if (!around || involved.includes(around))
      issues.set(id + '/' + reason, reason === 'ambiguous-wording' ? { id, reason, members: involved } : { id, reason });
  };
  const unique = rank(collect(articles, links, by, skip));
  const edits = new Map();
  check(Array.isArray(labels), 'Expected question labels');
  const candidates = new Map(unique.map(c => [c.id, c]));
  for (const entry of labels) {
    fields(entry, ['id', 'title', 'tag']);
    const candidate = candidates.get(entry.id);
    check(candidate && (!around || candidate.members.includes(around)) && !edits.has(entry.id),
      'Unknown or duplicate question');
    check(text(entry.title) && /[?？]$/u.test(entry.title) && text(entry.tag), 'Expected a question and tag');
    readingPaths([{ ...entry, members: candidate.members }], id => by.get(id)?.id);
    edits.set(entry.id, entry);
  }
  for (const c of unique) {
    const edited = edits.get(c.id);
    if (edited) {
      c.method = 'editor';
      c.title = edited.title;
      c.tag = edited.tag;
    } else c.tag ??= shorten(c.title, 32);
  }
  // A list of indistinguishable truncated prefixes is as ambiguous as
  // duplicate titles. Try the distinguishing end before asking for labels.
  for (const rows of Object.values(Object.groupBy(unique, c => canonical(c.tag)))) {
    if (rows.length < 2) continue;
    for (const c of rows) {
      if (c.method === 'editor' || c.title.length <= 32) continue;
      const suffix = c.title.slice(-31).replace(/^[\uDC00-\uDFFF]/, '');
      const firstSpace = suffix.indexOf(' ');
      c.tag = '…' + (firstSpace >= 0 && firstSpace < 15 ? suffix.slice(firstSpace + 1) : suffix);
    }
  }
  const names = Object.groupBy(unique, c => canonical(c.title));
  const tags = Object.groupBy(unique, c => canonical(c.tag));
  const paths = [], evidence = [];
  let remaining = 0;
  for (const c of unique) {
    const { id, title, tag, members, method, source, edges } = c;
    if (around && !members.includes(around)) continue;
    if (!canonical(title) || names[canonical(title)].length > 1 || !canonical(tag) || tags[canonical(tag)].length > 1) {
      skip(id, 'ambiguous-wording', members);
      continue;
    }
    if (paths.length === limit) {
      remaining++;
      continue;
    }
    paths.push({ id, title, tag, members });
    evidence.push({ id, method, source, edges });
  }
  const review = [...issues.values()].sort((a, b) => compare(a.id, b.id) || compare(a.reason, b.reason));
  return { paths: readingPaths(paths, id => by.get(id)?.id), evidence, review, remaining };
}
