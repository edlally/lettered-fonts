// npm run dev   the site on http://localhost:3000 with live reload; ring-engine changes are rebuilt and hot-swapped
// npm run live  the same, and it also pulls new commits from GitHub every 20 s, so the page updates by itself
//
// PORT=4000 npm run dev   (or: npm run dev -- --port 4000) to use another port.
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const live = args.includes('--live');
const pi = args.indexOf('--port');
const port = (pi >= 0 && args[pi + 1]) || process.env.PORT || '3000';
const POLL_MS = 20_000;

const nextBin = createRequire(import.meta.url).resolve('next/dist/bin/next');
const node = (script, extra = []) => spawn(process.execPath, [script, ...extra], { cwd: ROOT, stdio: 'inherit' });
const say = (msg) => console.log(`\x1b[36m[${live ? 'live' : 'dev'}]\x1b[0m ${msg}`);

// 1. assemble the ring engines once (the site imports their version stamps), then keep watching them
spawnSync(process.execPath, [join(ROOT, 'scripts', 'build-engine.mjs')], { cwd: ROOT, stdio: 'inherit' });
const children = new Set();
const track = (c) => { children.add(c); c.on('exit', () => children.delete(c)); return c; };
track(node(join(ROOT, 'scripts', 'build-engine.mjs'), ['--watch']));

// 2. the Next.js dev server
let next = track(node(nextBin, ['dev', '-p', port]));
const restartNext = () => {
  next.kill();
  next = track(node(nextBin, ['dev', '-p', port]));
};

// 3. live: follow the GitHub branch
const git = (...a) => spawnSync('git', a, { cwd: ROOT, encoding: 'utf8' });
let warned = false;
function update() {
  if (git('rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}').status !== 0) {
    if (!warned) say('this folder is not a git clone with a GitHub branch, so it will not update itself.');
    warned = true;
    return;
  }
  if (git('fetch', '--quiet').status !== 0) {
    if (!warned) say('could not reach GitHub just now; will keep trying.');
    warned = true;
    return;
  }
  warned = false;
  const behind = Number(git('rev-list', '--count', 'HEAD..@{u}').stdout.trim() || 0);
  if (!behind) return;
  const before = git('rev-parse', 'HEAD').stdout.trim();
  const pull = git('pull', '--ff-only', '--quiet');
  if (pull.status !== 0) {
    say('a new version is on GitHub, but files changed in this folder block the update (see `git status`).');
    return;
  }
  say(`updated → ${git('log', '-1', '--pretty=%s').stdout.trim()}`);
  const changed = git('diff', '--name-only', before, 'HEAD').stdout.split('\n');
  if (changed.some((f) => f === 'package.json' || f === 'package-lock.json')) {
    say('installing new packages…');
    spawnSync('npm', ['install'], { cwd: ROOT, stdio: 'inherit', shell: true });
    restartNext();
  }
}
if (live) {
  say(`open http://localhost:${port} — new versions pushed to GitHub appear automatically (checked every ${POLL_MS / 1000} s)`);
  update();
  setInterval(update, POLL_MS);
}

const stop = () => {
  for (const c of children) c.kill();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
