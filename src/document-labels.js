export const roles = {
  topic: 'Topic',
  report: 'Report',
  synthesis: 'Overview',
  decision: 'Decision',
  idea: 'Proposal',
  task: 'Task',
  question: 'Question',
  goal: 'Goal',
};
export const relations = {
  answers: 'Answer',
  follows: 'Sequence',
  reviews: 'Review',
  supersedes: 'Replacement',
  uses: 'Input',
  refs: 'Reference',
  opposes: 'Objection',
  disputes: 'Objection',
  supports: 'Support',
};
export const states = {
  active: 'In progress',
  review: 'Needs review',
  done: 'Done',
  me: 'Needs you',
  them: 'Awaiting reply',
  pause: 'Paused',
  cancel: 'Cancelled',
  idea: 'Idea',
};
export const label = (dict, key) => (Object.hasOwn(dict, key) ? dict[key] : key);
export const no = (n) => String(n.no).padStart(2, '0');
export const origins = { recorded: 'Recorded', reconstructed: 'Reconstructed', example: 'Example' };
export const textKinds = { original: 'Original text', summary: 'Summary' };
export function provenance(n) {
  return [
    Object.hasOwn(origins, n.origin) && origins[n.origin],
    Object.hasOwn(textKinds, n.textKind) && textKinds[n.textKind],
  ].filter(Boolean).join(' · ');
}
export const review = (n) => {
  if (!n.freshness || n.freshness === 'current') return '';
  if (n.freshness === 'blocked') return 'Waiting for input review';
  if (n.freshness === 'missing') return 'Input unavailable';
  return 'Review inputs';
};
