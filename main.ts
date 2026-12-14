// SIGILFALL TACTICS hand-in program (Node 22, standard library only).
// Copies the static game and its screenshots beside this file into the
// grader output directory, then writes dossier.json with the vendored
// make.fun library so the judge sees exactly the shipped files.
// Local check:  MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const root = fileURLToPath(new URL('.', import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Fail loudly and early if the entry is incomplete, instead of handing the
// grader a dossier built from half a game.
for (const required of ['game/index.html', 'game/src/main.js', 'screenshots']) {
  if (!existsSync(join(root, required))) {
    console.error(`SIGILFALL hand-in aborted: missing ${required}`);
    process.exit(1);
  }
}

mkdirSync(outDir, { recursive: true });
cpSync(join(root, 'game'), join(outDir, 'game'), { recursive: true });
if (existsSync(join(root, 'screenshots'))) {
  cpSync(join(root, 'screenshots'), join(outDir, 'screenshots'), { recursive: true });
}

const dossier = buildDossier(outDir, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
});
writeFileSync(join(outDir, 'dossier.json'), dossier);
console.log(`SIGILFALL dossier written: ${dossier.length} bytes`);
