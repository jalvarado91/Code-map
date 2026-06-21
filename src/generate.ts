import { mkdir, writeFile, readFile, copyFile, access } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { execSync } from 'child_process';
import { parseDiff } from './parse-diff.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const arg = process.argv[2];
const match = arg?.match(/^([^/]+\/[^#]+)#(\d+)$/);
if (!match) {
  console.error('Usage: npm run generate -- <owner>/<repo>#<number>');
  process.exit(1);
}

const [, repo, prNumber] = match;
const slug = `${repo.replace('/', '-')}-${prNumber}`;
const outDir = path.resolve(`output/pr-${slug}`);
const levelsDir = path.join(outDir, 'levels');
const assetsDir = path.join(outDir, 'assets');

async function fileExists(p: string): Promise<boolean> {
  try { await access(p); return true; } catch { return false; }
}

async function readJSON<T>(p: string): Promise<T | null> {
  try { return JSON.parse(await readFile(p, 'utf8')) as T; } catch { return null; }
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export interface PRMeta {
  title: string;
  number: number;
  repo: string;
  author: string;
  body: string;
  files: string[];
  additions: number;
  deletions: number;
}

async function fetchPR(): Promise<{ meta: PRMeta; rawPatch: string }> {
  console.log(`Fetching PR #${prNumber} from ${repo}...`);

  const viewJson = execSync(
    `gh pr view ${prNumber} --repo ${repo} --json title,number,author,body,files,additions,deletions`,
    { encoding: 'utf8' }
  );
  const raw = JSON.parse(viewJson);
  const meta: PRMeta = {
    title: raw.title,
    number: raw.number,
    repo,
    author: raw.author.login,
    body: raw.body ?? '',
    files: (raw.files ?? []).map((f: { path: string }) => f.path),
    additions: raw.additions ?? 0,
    deletions: raw.deletions ?? 0,
  };

  const rawPatch = execSync(`gh pr diff ${prNumber} --repo ${repo}`, {
    encoding: 'utf8',
    maxBuffer: 50 * 1024 * 1024,
  });

  await writeFile(path.join(outDir, 'meta.json'), JSON.stringify(meta, null, 2));
  await writeFile(path.join(outDir, 'raw.patch'), rawPatch);
  return { meta, rawPatch };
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
  await mkdir(levelsDir, { recursive: true });
  await mkdir(assetsDir, { recursive: true });

  // Fetch PR data (cached after first run)
  const metaPath = path.join(outDir, 'meta.json');
  const patchPath = path.join(outDir, 'raw.patch');
  let meta: PRMeta;
  let rawPatch: string;

  if (await fileExists(metaPath) && await fileExists(patchPath)) {
    console.log('Using cached PR data.');
    meta = JSON.parse(await readFile(metaPath, 'utf8'));
    rawPatch = await readFile(patchPath, 'utf8');
  } else {
    ({ meta, rawPatch } = await fetchPR());
  }

  // Read whatever level JSONs exist — Claude writes these via its Write tool
  const levels: Record<number, unknown> = {};

  const l1 = await readJSON(path.join(levelsDir, '1-overview.json'));
  if (l1) levels[1] = l1;

  const l2 = await readJSON(path.join(levelsDir, '2-filemap.json'));
  if (l2) levels[2] = l2;

  const l3 = await readJSON(path.join(levelsDir, '3-pseudocode.json'));
  if (l3) levels[3] = l3;

  // Level 4: merge annotations with actual diff content from raw.patch
  const l4 = await readJSON<{
    files: Array<{ path: string; hunks: Array<{ header: string; annotation: string }> }>;
  }>(path.join(levelsDir, '4-annotated.json'));
  if (l4) {
    const fileDiffs = parseDiff(rawPatch);
    levels[4] = {
      files: l4.files.map((f) => {
        const fd = fileDiffs.find((d) => d.path === f.path);
        return {
          path: f.path,
          hunks: f.hunks.map((h) => ({
            ...h,
            diff: fd?.hunks.find((rh) => rh.header === h.header)?.lines.join('\n') ?? '',
          })),
        };
      }),
    };
  }

  // Level 5: raw diff — always present, no generation needed
  levels[5] = { diff: rawPatch };

  // Copy viewer assets
  const viewerDir = path.join(__dirname, 'viewer');
  await copyFile(path.join(viewerDir, 'viewer.js'), path.join(assetsDir, 'viewer.js'));
  await copyFile(path.join(viewerDir, 'viewer.css'), path.join(assetsDir, 'viewer.css'));

  await writeFile(path.join(outDir, 'index.html'), buildHtml(meta, levels));

  const generated = Object.keys(levels).map(Number).sort();
  console.log(`\nLevels available: ${generated.join(', ')} / 5`);
  console.log(`Open with:\n  open ${outDir}/index.html\n`);
}

main().catch((e) => { console.error(e.message); process.exit(1); });
