import Anthropic from '@anthropic-ai/sdk';
import type { PRMeta } from '../fetch-pr.js';

export interface FileMapEntry {
  path: string;
  description: string;
  role: 'feature' | 'fix' | 'refactor' | 'test' | 'config' | 'docs' | 'other';
}

export interface FilemapLevel {
  files: FileMapEntry[];
}

const MAX_PATCH_CHARS = 80_000;

export async function generateFilemap(
  client: Anthropic,
  meta: PRMeta,
  rawPatch: string
): Promise<FilemapLevel> {
  const patch =
    rawPatch.length > MAX_PATCH_CHARS
      ? rawPatch.slice(0, MAX_PATCH_CHARS) + '\n\n[diff truncated]'
      : rawPatch;

  const msg = await client.messages.create({
    model: 'claude-sonnet-4-6',
    max_tokens: 2048,
    messages: [
      {
        role: 'user',
        content: `Analyze this PR diff and describe each changed file in one sentence. Return JSON only, no markdown fences.

PR: ${meta.title}

Diff:
${patch}

Return exactly this JSON shape:
{
  "files": [
    {
      "path": "src/foo.ts",
      "description": "one sentence describing what changed and why",
      "role": "feature|fix|refactor|test|config|docs|other"
    }
  ]
}`,
      },
    ],
  });

  const text = (msg.content[0] as { text: string }).text.trim();
  return JSON.parse(text.replace(/^```json\n?|\n?```$/g, ''));
}
