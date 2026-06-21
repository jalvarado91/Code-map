export interface FileDiff {
  path: string;
  content: string;
  hunks: Hunk[];
}

export interface Hunk {
  header: string;
  lines: string[];
}

export function parseDiff(patch: string): FileDiff[] {
  const files: FileDiff[] = [];
  const blocks = patch.split(/(?=^diff --git )/m).filter(Boolean);

  for (const block of blocks) {
    const pathMatch = block.match(/^diff --git a\/.+ b\/(.+)$/m);
    if (!pathMatch) continue;
    const filePath = pathMatch[1];
    const hunks = parseHunks(block);
    files.push({ path: filePath, content: block, hunks });
  }

  return files;
}

function parseHunks(block: string): Hunk[] {
  const hunks: Hunk[] = [];
  const parts = block.split(/(?=^@@)/m).slice(1);

  for (const part of parts) {
    const headerMatch = part.match(/^(@@[^@\n]+@@[^\n]*)/);
    if (!headerMatch) continue;
    const lines = part.split('\n').slice(1);
    hunks.push({ header: headerMatch[1].trim(), lines });
  }

  return hunks;
}
