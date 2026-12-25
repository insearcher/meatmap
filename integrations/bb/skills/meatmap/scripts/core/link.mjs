// A deliberately small, portable subset of YAML. Never evaluate a marker as
// shell input, Git configuration, a file name or permission to fetch anything.
export function projectLink(text) {
  function invalid() {
    throw Error('Invalid .meatmap');
  }
  if (typeof text !== 'string' || text.length > 1024) invalid();
  const values = new Map();
  for (const line of text.replaceAll('\r\n', '\n').split('\n')) {
    if (!line) continue;
    const match = /^(version|repository|branch): +([!-~]+)$/.exec(line);
    if (!match || values.has(match[1])) invalid();
    values.set(match[1], match[2]);
  }
  const repo = values.get('repository');
  const branch = values.get('branch');
  const match = repo?.match(/^https:\/\/github\.com\/([a-z0-9][a-z0-9-]{0,38})\/([a-z0-9_.-]{1,100})$/i);
  if (values.get('version') !== '1' || !match || match[1].endsWith('-') ||
      /^\.{1,2}$|\.git$/i.test(match[2]) || !branch || branch.length > 200 ||
      !/^[a-z0-9_][a-z0-9_./-]*$/i.test(branch) || branch.includes('..') ||
      branch.split('/').some(s => !s || s.startsWith('.') || s.endsWith('.') || s.endsWith('.lock')))
    invalid();
  return { repository: repo.toLowerCase(), branch };
}
