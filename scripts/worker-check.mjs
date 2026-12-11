// Compares the live now-playing Worker with the build in this repo.
//
//   node scripts/worker-check.mjs                 prints JSON { expected, live, match, url }
//   node scripts/worker-check.mjs --fingerprint   prints only the repo build's fingerprint
//   node scripts/worker-check.mjs --wait          retries for about 60 s, exits 1 if it never matches
//
// The fingerprint covers every file that ends up in the Worker. It is passed
// to `wrangler deploy --var BUILD:<fingerprint>` and the Worker sends it back
// in its x-build header.

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const FILES = ['worker/src/index.mjs', 'worker/src/generated.mjs', 'lib/strip.mjs', 'worker/wrangler.toml'];

export function fingerprint() {
  const hash = createHash('sha256');
  for (const file of FILES) {
    hash.update(file + '\0');
    hash.update(readFileSync(ROOT + file));
    hash.update('\0');
  }
  return hash.digest('hex').slice(0, 12);
}

async function liveBuild(url) {
  try {
    const res = await fetch(url, { headers: { 'cache-control': 'no-cache' } });
    return res.headers.get('x-build');
  } catch {
    return null;
  }
}

const args = new Set(process.argv.slice(2));
const expected = fingerprint();

if (args.has('--fingerprint')) {
  console.log(expected);
  process.exit(0);
}

const url = JSON.parse(readFileSync(ROOT + 'config.json', 'utf8')).nowPlaying?.workerUrl;
if (!url) {
  console.log(JSON.stringify({ expected, live: null, match: true, url: null, note: 'no workerUrl configured' }));
  process.exit(0);
}

const tries = args.has('--wait') ? 12 : 1;
let live = null;
for (let i = 0; i < tries; i++) {
  if (i) await new Promise((r) => setTimeout(r, 5000));
  live = await liveBuild(url);
  if (live === expected) break;
}

const match = live === expected;
console.log(JSON.stringify({ expected, live, match, url }));
if (args.has('--wait') && !match) process.exit(1);
