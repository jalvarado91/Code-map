import Anthropic from '@anthropic-ai/sdk';
import type { PRMeta } from '../fetch-pr.js';

export interface OverviewLevel {
  summary: string;
  diagram: string;
}

const MAX_PATCH_CHARS = 80_000;

export async function generateOverview(
  client: Anthropic,
  meta: PRMeta,
  rawPatch: string
): Promise<OverviewLevel> {
  const patch =
    rawPatch.length > MAX_PATCH_CHARS
      ? rawPatch.slice(0, MAX_PATCH_CHARS) + '\n\n[diff truncated]'
      : rawPatch;

  const msg = await client.messages.create({
    model: 'claude-sonnet-4-6',
    max_tokens: 1024,
    messages: [
      {
        role: 'user',
        content: `You are analyzing a GitHub Pull Request. Return JSON only, no markdown fences.

PR: ${meta.repo}#${meta.number} — ${meta.title}
Author: ${meta.author}
Description: ${meta.body || '(none)'}
Files changed: ${meta.files.join(', ')}
+${meta.additions} -${meta.deletions}

Diff:
${patch}

Return exactly this JSON shape:
{
  "summary": "2-3 sentences: what does this PR do and why",
  "diagram": "a Mermaid flowchart or graph showing the key components/flows affected"
}`,
      },
    ],
  });

  const text = (msg.content[0] as { text: string }).text.trim();
  return JSON.parse(text.replace(/^```json\n?|\n?```$/g, ''));
}
