// Mark only prose tokens. Code, escaped punctuation and existing links stay literal.
// Group disclosures by top-level block to keep controls out of tables and headings.
export function annotate(tokens, { citations = [], openQuestions = [] } = {}) {
  const sources = new Map(citations.filter(s => s.id !== undefined).map(s => [s.id, s]));
  const numbers = new Map(), blocks = new Map(), gaps = new Map();
  const questions = new Map(openQuestions.map(q => [q.question + ' **Source needed.**', q]));
  let position = 0;
  function walk(token, marks) {
    if (['link', 'image', 'html', 'code', 'codespan', 'escape'].includes(token.type)) return;
    if (token.items) for (const item of token.items) walk(item, marks);
    if (token.type === 'table')
      for (const row of [token.header, ...token.rows]) for (const cell of row) walk(cell, marks);
    if (!token.tokens) return;
    token.tokens = token.tokens.flatMap(t => {
      if (t.type !== 'text' || t.tokens) {
        walk(t, marks);
        return [t];
      }
      const parts = [];
      let start = 0;
      for (const match of t.text.matchAll(/\[\^([^\]\s]+)\]/gu)) {
        const label = match[1];
        const item = sources.get(label);
        if (item && !numbers.has(label)) numbers.set(label, numbers.size + 1);
        const mark = { label, item, position: position++, number: numbers.get(label) };
        marks.push(mark);
        if (match.index > start) parts.push({type: 'text', text: t.text.slice(start, match.index)});
        parts.push({type: 'citation', mark});
        start = match.index + match[0].length;
      }
      if (!start) return [t];
      if (start < t.text.length) parts.push({type: 'text', text: t.text.slice(start)});
      return parts;
    });
  }
  tokens.forEach((token, index) => {
    if (token.type === 'paragraph' && questions.has(token.text)) {
      gaps.set(index, questions.get(token.text));
      questions.delete(token.text);
      return;
    }
    const marks = [];
    walk(token, marks);
    if (marks.length) blocks.set(index, marks);
  });
  const uncited = citations.filter(s => !numbers.has(s.id));
  return { blocks, gaps, questions: [...questions.values()], uncited };
}
