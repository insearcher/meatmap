#!/usr/bin/env node
import { noteUsage, runNotes } from './cli/notes-cli.mjs';

const help = noteUsage.map((line) => 'node notes.mjs ' + line).join('\n');
const [cmd, dir, ...args] = process.argv.slice(2);
try {
  if (cmd === '--help' || cmd === '-h') console.log(help);
  else runNotes(cmd, dir, args, help);
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
