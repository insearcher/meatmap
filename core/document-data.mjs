// Keep explanations separate from geometry. A single visible arrow can stand
// for several links including an exact edition of the same input.
function relationships(docs) {
  const edges = [];
  for (const doc of docs) {
    for (const { from, rel, why, edition } of doc.links)
      edges.push({ a: from, b: doc.id, rel, txt: why, type: 'refs', edition });
    for (const { id, edition } of doc.uses)
      edges.push({
        a: id,
        b: doc.id,
        rel: 'input',
        txt: 'Based on edition ' + edition.slice(0, 12),
        type: 'uses',
        edition,
      });
    if (doc.supersedes)
      edges.push({
        a: doc.supersedes,
        b: doc.id,
        rel: 'supersedes',
        txt: 'Previous decision preserved.',
        type: 'refs',
      });
  }
  if (edges.length > 10000) throw Error('project exceeds 10000 relationships');
  return edges;
}

// Validate the complete model once. No layout or renderer is needed to inspect it.
export function documentData(model) {
  const { main, by, status } = model;
  const all = [...new Set([...main.order, ...by.keys()])];
  if (all.length > 1000) throw Error('project exceeds 1000 documents');
  const docs = all.map((id) => by.get(id));
  const graph = relationships(docs);
  const nodes = docs.map((d, i) => {
    const labels = main.labels?.[d.id];
    const short = labels?.short || d.short || d.title;
    return {
      id: d.id,
      no: i + 1,
      kind: d.role,
      step: model.steps.length === 1 ? 1 : d.step,
      title: d.title,
      short,
      tiny: labels?.tiny || d.tiny || short,
      by: d.by,
      state: d.state,
      ...(d.origin && { origin: d.origin }),
      ...(d.textKind && { textKind: d.textKind }),
      revision: d.revision,
      basis: d.basis,
      uses: d.uses,
      sources: d.sources,
      ...(d.materials && { materials: d.materials }),
      ...(d.citations && { citations: d.citations }),
      ...(d.openQuestions && { openQuestions: d.openQuestions }),
      body: d.body,
      freshness: status.get(d.id),
    };
  });
  const specs = [{ id: 'main', title: 'Full map', order: all }];
  for (const item of model.views) {
    if (item.id !== 'main') specs.push(item);
    else if (item.groups.length)
      specs.push({ ...item, id: 'main:fold', title: 'Group by overview', order: all });
  }
  if (specs.length > 32) throw Error('project exceeds 32 views');
  for (const spec of specs) {
    if (!spec.order.length) throw Error('empty document view');
  }
  return { nodes, graph, specs };
}
