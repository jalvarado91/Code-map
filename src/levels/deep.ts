import Anthropic from '@anthropic-ai/sdk';
import { parseDiff } from '../parse-diff.js';
import type { PRMeta } from '../fetch-pr.js';

export interface PseudocodeLevel {
  files: Array<{ path: string; pseudocode: string }>;
}

export interface AnnotatedLevel {
  files: Array<{
    path: string;
    hunks: Array<{ header: string; diff: string; annotation: string }>;
  }>;
}

const MAX_FILES = 20;

export async function generateDeep(
  client: Anthropic,
  meta: PRMeta,
  rawPatch: string
): Promise<{ pseudocode: PseudocodeLevel; annotated: AnnotatedLevel }> {
  const fileDiffs = parseDiff(rawPatch).slice(0, MAX_FILES);

  const results = await Promise.all(
    fileDiffs.map((f) => analyzeFile(client, meta, f.path, f.content, f.hunks))
  );

  return {
    pseudocode: {
      files: results.map((r) => ({ path: r.path, pseudocode: r.pseudocode })),
    },
    annotated: {
      files: results.map((r) => ({ path: r.path, hunks: r.hunks })),
    },
  };
}

async function analyzeFile(
  client: Anthropic,
  meta: PRMeta,
  filePath: string,
  fileDiff: string,
  rawHunks: Array<{ header: string; lines: string[] }>
): Promise<{
  path: string;
  pseudocode: string;
  hunks: Array<{ header: string; diff: string; annotation: string }>;
}> {
  const msg = await client.messages.create({
    model: 'claude-sonnet-4-6',
    max_tokens: 2048,
    messages: [
      {
        role: 'user',
        content: `Analyze changes to "${filePath}" in PR "${meta.title}". Return JSON only, no markdown fences.

Diff:
${fileDiff}

Return exactly this JSON shape:
{
  "pseudocode": "pseudocode or structured prose describing what changed in this file",
  "hunks": [
    { "header": "@@ ... @@", "annotation": "one sentence explaining what this change does" }
  ]
}
Use the exact hunk header strings from the diff.`,
      },
    ],
  });

  const text = (msg.content[0] as { text: string }).text.trim();
  const parsed: { pseudocode: string; hunks: Array<{ header: string; annotation: string }> } =
    JSON.parse(text.replace(/^```json\n?|\n?```$/g, ''));

  const hunks = parsed.hunks.map((h) => {
    const raw = rawHunks.find((rh) => rh.header === h.header);
    return {
      header: h.header,
      diff: raw ? raw.lines.join('\n') : '',
      annotation: h.annotation,
    };
  });

  return { path: filePath, pseudocode: parsed.pseudocode, hunks };
}
