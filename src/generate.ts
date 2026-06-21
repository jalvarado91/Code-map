import { mkdir, writeFile, readFile, copyFile, access } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import Anthropic from '@anthropic-ai/sdk';
import { fetchPR, type PRMeta } from './fetch-pr.js';
import { generateOverview } from './levels/overview.js';
import { generateFilemap } from './levels/filemap.js';
import { generateDeep } from './levels/deep.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const arg = process.argv[2];
const forceLevelIdx = process.argv.indexOf('--force-level');
const forceLevel = forceLevelIdx !== -1 ? parseInt(process.argv[forceLevelIdx + 1]) : -1;

const match = arg?.match(/^([^/]+\/[^#]+)#(\d+)$/);
if (!match) {
  console.error('Usage: npm run generate -- <owner>/<repo>#<number> [--force-level <1-4>]');
  process.exit(1);
}

const [, repo, prNumber] = match;
const slug = `${repo.replace('/', '-')}-${prNumber}`;
const outDir = path.resolve(`output/pr-${slug}`);
const levelsDir = path.join(outDir, 'levels');
const assetsDir = path.join(outDir, 'assets');

async function fileExists(p: string): Promise<boolean> {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

async function readJSON<T>(p: string): Promise<T> {
  return JSON.parse(await readFile(p, 'utf8')) as T;
}

async function needsGeneration(levelNum: number, filePath: string): Promise<boolean> {
  return forceLevel === levelNum || !(await fileExists(filePath));
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildHtml(meta: PRMeta, levels: Record<number, unknown>): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>PR Map: #${meta.number} — ${escapeHtml(meta.title)}</title>
  <link rel="stylesheet" href="assets/viewer.css">
  <script src="https://cdn.jsdelivr.net/npm/mermaid@10/dist/mermaid.min.js"><\/script>
</head>
<body>
  <div id="app">
    <header id="header">
      <div class="pr-info">
        <a class="pr-ref" href="https://github.com/${meta.repo}/pull/${meta.number}" target="_blank">${escapeHtml(meta.repo)}#${meta.number}</a>
        <h1 class="pr-title">${escapeHtml(meta.title)}</h1>
        <span class="pr-stats">+${meta.additions} −${meta.deletions} · ${meta.files.length} files</span>
      </div>
      <div class="level-badge" id="levelBadge"></div>
    </header>
    <div id="layout">
      <nav id="fileNav"></nav>
      <main id="content"></main>
      <div id="zoomPanel">
        <button id="btnZoomOut" class="zoom-btn" title="More abstract (zoom out)">−</button>
        <div id="levelDots"></div>
        <button id="btnZoomIn" class="zoom-btn" title="More detail (zoom in)">+</button>
      </div>
    </div>
  </div>
  <script>
window.PR_META = ${JSON.stringify(meta)};
window.PR_LEVELS = ${JSON.stringify(levels)};
  <\/script>
  <script src="assets/viewer.js"><\/script>
</body>
</html>`;
}

async function main() {
  if (!process.env.ANTHROPIC_API_KEY) {
    console.error('Error: ANTHROPIC_API_KEY is not set.');
    process.exit(1);
  }

  await mkdir(levelsDir, { recursive: true });
  await mkdir(assetsDir, { recursive: true });

  const client = new Anthropic();
  const levels: Record<number, unknown> = {};

  // Fetch PR data (cached after first run)
  const metaPath = path.join(outDir, 'meta.json');
  const patchPath = path.join(outDir, 'raw.patch');
  let meta: PRMeta;
  let rawPatch: string;

  if (await fileExists(metaPath) && await fileExists(patchPath)) {
    console.log('Using cached PR data.');
    meta = await readJSON<PRMeta>(metaPath);
    rawPatch = await readFile(patchPath, 'utf8');
  } else {
    ({ meta, rawPatch } = await fetchPR(repo, prNumber, outDir));
  }

  // Level 1: Overview
  const l1Path = path.join(levelsDir, '1-overview.json');
  if (await needsGeneration(1, l1Path)) {
    console.log('Generating level 1 (Overview)...');
    const l1 = await generateOverview(client, meta, rawPatch);
    await writeFile(l1Path, JSON.stringify(l1, null, 2));
    levels[1] = l1;
  } else {
    console.log('Level 1 cached.');
    levels[1] = await readJSON(l1Path);
  }

  // Level 2: File map
  const l2Path = path.join(levelsDir, '2-filemap.json');
  if (await needsGeneration(2, l2Path)) {
    console.log('Generating level 2 (File Map)...');
    const l2 = await generateFilemap(client, meta, rawPatch);
    await writeFile(l2Path, JSON.stringify(l2, null, 2));
    levels[2] = l2;
  } else {
    console.log('Level 2 cached.');
    levels[2] = await readJSON(l2Path);
  }

  // Levels 3+4: Pseudocode + Annotated (one Claude call per file, results split)
  const l3Path = path.join(levelsDir, '3-pseudocode.json');
  const l4Path = path.join(levelsDir, '4-annotated.json');
  const needL3 = await needsGeneration(3, l3Path);
  const needL4 = await needsGeneration(4, l4Path);

  if (needL3 || needL4) {
    console.log('Generating levels 3+4 (Pseudocode + Annotated Diff)...');
    const { pseudocode, annotated } = await generateDeep(client, meta, rawPatch);
    await writeFile(l3Path, JSON.stringify(pseudocode, null, 2));
    await writeFile(l4Path, JSON.stringify(annotated, null, 2));
    levels[3] = pseudocode;
    levels[4] = annotated;
  } else {
    console.log('Levels 3+4 cached.');
    levels[3] = await readJSON(l3Path);
    levels[4] = await readJSON(l4Path);
  }

  // Level 5: raw diff — always included, no Claude call
  levels[5] = { diff: rawPatch };

  // Copy viewer assets
  const viewerDir = path.join(__dirname, 'viewer');
  await copyFile(path.join(viewerDir, 'viewer.js'), path.join(assetsDir, 'viewer.js'));
  await copyFile(path.join(viewerDir, 'viewer.css'), path.join(assetsDir, 'viewer.css'));

  // Write index.html with all level data inlined
  await writeFile(path.join(outDir, 'index.html'), buildHtml(meta, levels));

  console.log(`\nDone! Open with:\n  open ${outDir}/index.html\n`);
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
