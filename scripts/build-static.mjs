// Static export of the site into out/ (preview build: relative asset paths, no server routes, checkout off).
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const nextBin = createRequire(import.meta.url).resolve('next/dist/bin/next');
const r = spawnSync(process.execPath, [nextBin, 'build'], {
  stdio: 'inherit',
  env: { ...process.env, LETTERED_STATIC: '1', NEXT_PUBLIC_DEPLOY_TARGET: 'static', NEXT_PUBLIC_ASSET_BASE: './' },
});
process.exit(r.status ?? 1);
