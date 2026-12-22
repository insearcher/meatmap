// Keep the entire selection hidden until its last member is available.
// Even a title can give away what happened in a later stage.
export function pathsAtStep(paths, available) {
  return paths?.filter(path => path.members.every(available)) ?? [];
}
