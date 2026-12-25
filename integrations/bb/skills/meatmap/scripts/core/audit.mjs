// Compare the work map with an independently collected set of message IDs.
// Only the IDs enter this adapter. Chat text and attachments stay in the chat.
export function audit(graph, input) {
  const keys = new Set();
  for (const raw of input.split(/\r?\n/)) {
    const key = raw.trim();
    if (!key) continue;
    if (!/^[^\s,\x00-\x1f\x7f]{1,512}$/u.test(key))
      throw Error('expected one message ID per line, without text');
    keys.add(key);
  }
  if (!keys.size) throw Error('no message IDs to compare');
  const sources = new Set(graph.nodes.flatMap((n) => n.sources));
  const evidence = new Set(graph.nodes.flatMap((n) => [n.answer, n.checked]).filter(Boolean));
  const tracked = new Map();
  for (const p of graph.prompts) {
    if (!tracked.has(p.key)) tracked.set(p.key, []);
    tracked.get(p.key).push(p);
  }
  const unseen = [],
    unlisted = [],
    onlyEvidence = [],
    context = [];
  let mapped = 0,
    items = 0;
  for (const key of keys) {
    const entries = tracked.get(key) || [];
    const named = entries.filter((p) => p.id);
    items += named.length;
    if (!entries.length) unlisted.push(key);
    else if (!named.length) context.push(key);
    if (sources.has(key)) mapped++;
    else if (evidence.has(key)) onlyEvidence.push(key);
    else unseen.push(key);
  }
  // An overlap is useful (e.g. unknown AND unlisted), so never sum the two as a count.
  const gaps = graph.gaps.filter((p) => keys.has(p.key)).map(({ key, id, issue }) => ({ key, id, issue }));
  const pending = !!(unseen.length || unlisted.length || gaps.length);
  return { messages: keys.size, mapped, items, context, onlyEvidence, unseen, unlisted, gaps, pending };
}

export function printAudit(a) {
  const lines = [
    'Incoming · ' +
      a.messages +
      '   In sources · ' +
      a.mapped +
      '   Only in replies · ' +
      a.onlyEvidence.length,
    'Named items · ' + a.items + '   Messages without separate items · ' + a.context.length,
  ];
  for (const key of a.unseen) lines.push('No link to map · ' + key);
  for (const key of a.unlisted) lines.push('Outside the incoming list · ' + key);
  for (const key of a.onlyEvidence) lines.push('Confirmation or reply only · ' + key);
  for (const p of a.gaps) lines.push([p.key, p.id, p.issue].filter(Boolean).join(' · '));
  lines.push('Checked addresses and explicit assignments. Each agent is responsible for its report.');
  return lines.join('\n');
}
