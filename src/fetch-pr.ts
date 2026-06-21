import { execSync } from 'child_process';
import { writeFile, mkdir } from 'fs/promises';
import path from 'path';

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

export async function fetchPR(
  repo: string,
  prNumber: string,
  outDir: string
): Promise<{ meta: PRMeta; rawPatch: string }> {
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

  const rawPatch = execSync(
    `gh pr diff ${prNumber} --repo ${repo}`,
    { encoding: 'utf8', maxBuffer: 50 * 1024 * 1024 }
  );

  await mkdir(outDir, { recursive: true });
  await writeFile(path.join(outDir, 'meta.json'), JSON.stringify(meta, null, 2));
  await writeFile(path.join(outDir, 'raw.patch'), rawPatch);

  return { meta, rawPatch };
}
