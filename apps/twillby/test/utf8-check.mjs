// Fails when a tracked text source file is not valid UTF-8 (the Relay "·" and "…" bytes once shipped as invalid sequences).
import {execSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
const root = execSync('git rev-parse --show-toplevel', {encoding: 'utf8'}).trim();
const skip = /\.(png|jpe?g|webp|gif|ico|svg|woff2?|pdf|lock)$|package-lock|docs\/evidence|\.runtime/;
let bad = 0;
for (const f of execSync('git ls-files', {cwd: root, encoding: 'utf8'}).split('\n').filter(f => f && !skip.test(f))) {
  try { new TextDecoder('utf-8', {fatal: true}).decode(readFileSync(root + '/' + f)); } catch { bad++; console.log('NOT UTF-8:', f); }
}
console.log(bad ? bad + ' file(s) with invalid UTF-8' : 'All tracked text files are valid UTF-8'); process.exit(bad ? 1 : 0);
