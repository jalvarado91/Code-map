Generate a PR map — a multi-level zoom viewer for a GitHub pull request.

## Usage
/pr-map <owner>/<repo>#<number>

## Steps

Parse `$ARGUMENTS` to extract:
- `REPO` — the `owner/repo` part
- `PR_NUM` — the number
- `SLUG` — `owner-repo-PR_NUM` (replace `/` with `-`)
- `OUT` — `output/pr-SLUG`
- `LEVELS` — `output/pr-SLUG/levels`

---

### 1. Fetch PR data

Run:
```
npm run generate -- REPO#PR_NUM
```

This fetches the diff (cached after first run) and builds whatever HTML exists.
Read `OUT/raw.patch` and `OUT/meta.json`.

---

### 2. Generate missing levels

For each level, check if the JSON file exists. Skip if it does. If not, generate the
content based on the diff and meta, then write the file.

---

**Level 1** → `LEVELS/1-overview.json`

Read the whole diff and PR description. Produce:
```json
{
  "summary": "2–3 sentences: what does this PR do and why",
  "diagram": "a valid Mermaid flowchart or graph showing key components/flows changed"
}
```

---

**Level 2** → `LEVELS/2-filemap.json`

For every file in the diff:
```json
{
  "files": [
    {
      "path": "src/foo.ts",
      "description": "one sentence: what changed and why",
      "role": "feature|fix|refactor|test|config|docs|other"
    }
  ]
}
```

---

**Level 3** → `LEVELS/3-pseudocode.json`

For every file, write pseudocode or structured prose describing *what changed*
(not what the whole file does — just the delta):
```json
{
  "files": [
    { "path": "src/foo.ts", "pseudocode": "structured prose of the changes" }
  ]
}
```

---

**Level 4** → `LEVELS/4-annotated.json`

For every file and every hunk, write one-sentence annotations.
Do NOT reproduce the diff lines — the build script injects those from raw.patch.
Match hunk headers exactly as they appear in the diff.
```json
{
  "files": [
    {
      "path": "src/foo.ts",
      "hunks": [
        { "header": "@@ -10,5 +10,8 @@ context", "annotation": "one sentence" }
      ]
    }
  ]
}
```

---

### 3. Build the viewer

Run again to pick up all generated levels and rebuild index.html:
```
npm run generate -- REPO#PR_NUM
```

### 4. Done

Tell the user:
```
open OUT/index.html
```
