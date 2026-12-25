#!/usr/bin/env node
import { projectUsage, runProject } from './cli/project-cli.mjs';
const [cmd, dir, ...args] = process.argv.slice(2);
try {
  if (['--help', '-h'].includes(cmd))
    console.log(projectUsage.map((line) => 'node project.mjs ' + line).join('\n'));
  else runProject(cmd, dir, args);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
