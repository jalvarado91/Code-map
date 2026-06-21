Generate a PR map — a multi-level zoom viewer for a GitHub pull request.

## Usage

```
/pr-map <owner>/<repo>#<number>
```

Example: `/pr-map jalvarado91/code-map#42`

## What it does

Fetches the PR diff with `gh`, generates 5 zoom levels using Claude, and
writes a local HTML viewer to `output/pr-<slug>/index.html`.

## Steps

1. Verify prerequisites:
   - `gh auth status` — must be authenticated
   - `echo $ANTHROPIC_API_KEY` — must be set
   - Run `npm install` if `node_modules/` is missing

2. Run the generator:
   ```
   npm run generate -- $ARGUMENTS
   ```
   Replace `$ARGUMENTS` with the PR ref the user provided (e.g. `jalvarado91/code-map#42`).

3. Open the output file printed at the end.

## Zoom levels

| Level | Name | Content |
|-------|------|---------|
| 1 | Overview | 2–3 sentence summary + Mermaid architecture diagram |
| 2 | File Map | Table of changed files with role and one-line description |
| 3 | Pseudocode | Per-file pseudocode of what changed |
| 4 | Annotated Diff | Diff hunks with inline AI explanations |
| 5 | Raw Diff | Standard colorized diff |

Levels 1–4 are **cached** after first run in `output/pr-<slug>/levels/`.
Level 5 is always the raw patch — no Claude call needed.

## Regenerating a specific level

```
npm run generate -- <owner>/<repo>#<number> --force-level <1-4>
```
