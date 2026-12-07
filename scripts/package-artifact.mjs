// Repackages the static export (out/) for hosts that reserve path segments starting with "_",
// such as Claude artifacts: out/_next/ becomes artifact/next/ and every "./_next/" reference
// (HTML, RSC payload, Turbopack's chunk base path) is rewritten to "./next/". Files whose own
// names start with "_" are segment-prefetch payloads a one-page site never requests; they are left out.
//   npm run build:artifact   ->  artifact/  (publish every file in it, paths relative to that folder)
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'out');
const DEST = join(ROOT, 'artifact');
const TEXT = /\.(html|js|css|txt)$/;

const walk = (d) => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]));

rmSync(DEST, { recursive: true, force: true });
const files = [];
for (const src of walk(OUT)) {
  const parts = relative(OUT, src).split(sep);
  if (parts[0] === '_next') parts[0] = 'next';
  if (parts.some((p) => p.startsWith('_'))) continue;
  // root page only: nested routes (rings/, checkout/) need absolute paths and a server
  if (parts.length > 1 && parts[0] !== 'next' && parts[0] !== 'engines') continue;
  if (parts.length === 1 && /\.txt$/.test(parts[0]) && parts[0] !== 'index.txt') continue;
  const rel = parts.join('/');
  const dst = join(DEST, ...parts);
  mkdirSync(dirname(dst), { recursive: true });
  if (TEXT.test(rel)) writeFileSync(dst, readFileSync(src, 'utf8').split('./_next/').join('./next/'));
  else cpSync(src, dst);
  files.push(rel);
}

const left = files.filter((f) => TEXT.test(f) && readFileSync(join(DEST, f), 'utf8').includes('_next/'));
if (left.length) throw new Error(`"_next/" still referenced in: ${left.join(', ')}`);
if (!files.includes('index.html') || !files.some((f) => f.startsWith('engines/'))) throw new Error('artifact/ is missing index.html or the ring engines');
console.log(`artifact/: ${files.length} files\n  ${files.sort().join('\n  ')}`);
