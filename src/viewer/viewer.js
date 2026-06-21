/* global mermaid */

const LEVEL_NAMES = {
  1: 'Overview',
  2: 'File Map',
  3: 'Pseudocode',
  4: 'Annotated Diff',
  5: 'Raw Diff',
};

const TOTAL_LEVELS = 5;
let currentLevel = 1;

const data = window.PR_LEVELS;
const meta = window.PR_META;

function escHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function slugify(s) {
  return s.replace(/[^a-zA-Z0-9]/g, '-');
}

// ── Renderers ────────────────────────────────────────────────────────────────

function renderOverview(d) {
  return `<div class="level-overview">
    <div class="card">
      <div class="card-label">What changed</div>
      <p class="summary-text">${escHtml(d.summary)}</p>
    </div>
    <div class="card">
      <div class="card-label">Diagram</div>
      <div class="mermaid">${escHtml(d.diagram)}</div>
    </div>
  </div>`;
}

function renderFilemap(d) {
  const rows = d.files
    .map(
      (f) => `<tr class="filemap-row">
      <td><span class="role-badge role-${escHtml(f.role ?? 'other')}">${escHtml(f.role ?? 'other')}</span></td>
      <td class="file-path-cell">${escHtml(f.path)}</td>
      <td class="file-desc-cell">${escHtml(f.description)}</td>
    </tr>`
    )
    .join('');
  return `<table class="filemap-table">
    <thead><tr><th>Role</th><th>File</th><th>Change</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>`;
}

function renderPseudocode(d) {
  return d.files
    .map(
      (f) => `<div class="file-section" id="fs-${slugify(f.path)}">
      <div class="file-header">${escHtml(f.path)}</div>
      <pre class="pseudocode-block">${escHtml(f.pseudocode)}</pre>
    </div>`
    )
    .join('');
}

function renderDiffLines(raw) {
  return (raw || '')
    .split('\n')
    .map((line) => {
      const cls = line.startsWith('+')
        ? 'added'
        : line.startsWith('-')
        ? 'removed'
        : line.startsWith('@@')
        ? 'hunk-marker'
        : 'context';
      return `<span class="diff-line ${cls}">${escHtml(line)}</span>`;
    })
    .join('');
}

function renderAnnotated(d) {
  return d.files
    .map(
      (f) => `<div class="file-section" id="fs-${slugify(f.path)}">
      <div class="file-header">${escHtml(f.path)}</div>
      ${f.hunks
        .map(
          (h) => `<div class="hunk">
          <div class="hunk-header-bar">${escHtml(h.header)}</div>
          <pre class="diff-lines">${renderDiffLines(h.diff)}</pre>
          <div class="annotation-bar">${escHtml(h.annotation)}</div>
        </div>`
        )
        .join('')}
    </div>`
    )
    .join('');
}

function renderRawDiff(d) {
  return `<pre class="diff-lines raw-diff-container">${renderDiffLines(d.diff)}</pre>`;
}

const RENDERERS = {
  1: renderOverview,
  2: renderFilemap,
  3: renderPseudocode,
  4: renderAnnotated,
  5: renderRawDiff,
};

// ── Navigation ───────────────────────────────────────────────────────────────

function renderFileNav(level) {
  const nav = document.getElementById('fileNav');
  const hasFiles = level === 3 || level === 4;
  nav.classList.toggle('hidden', !hasFiles);
  if (!hasFiles) return;

  const d = data[level];
  if (!d?.files) return;

  nav.innerHTML = d.files
    .map(
      (f) =>
        `<a class="nav-file" href="#fs-${slugify(f.path)}" title="${escHtml(f.path)}">${escHtml(
          f.path.split('/').pop() || f.path
        )}</a>`
    )
    .join('');
}

function updateZoomControl() {
  document.getElementById('levelBadge').textContent = LEVEL_NAMES[currentLevel];
  document.getElementById('btnZoomOut').disabled = currentLevel <= 1;
  document.getElementById('btnZoomIn').disabled = currentLevel >= TOTAL_LEVELS;

  document.querySelectorAll('.level-dot').forEach((dot, i) => {
    dot.classList.toggle('active', i + 1 === currentLevel);
  });
}

function setLevel(level) {
  if (level < 1 || level > TOTAL_LEVELS) return;
  currentLevel = level;

  const content = document.getElementById('content');
  content.classList.add('fading');

  setTimeout(() => {
    const d = data[level];
    if (!d) {
      content.innerHTML = `<div class="not-generated">
        <p>Level ${level} (${LEVEL_NAMES[level]}) not yet generated.</p>
        <code>npm run generate -- ${escHtml(meta.repo)}#${meta.number}</code>
      </div>`;
    } else {
      content.innerHTML = RENDERERS[level](d);
    }

    content.classList.remove('fading');
    renderFileNav(level);
    updateZoomControl();

    if (level === 1 && d && typeof mermaid !== 'undefined') {
      mermaid.run({ nodes: content.querySelectorAll('.mermaid') });
    }
  }, 120);
}

// ── Init ─────────────────────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', () => {
  if (typeof mermaid !== 'undefined') {
    mermaid.initialize({ startOnLoad: false, theme: 'dark' });
  }

  const dotsEl = document.getElementById('levelDots');
  for (let i = 1; i <= TOTAL_LEVELS; i++) {
    const dot = document.createElement('div');
    dot.className = 'level-dot';
    dot.title = LEVEL_NAMES[i];
    dot.addEventListener('click', () => setLevel(i));
    dotsEl.appendChild(dot);
  }

  document.getElementById('btnZoomOut').addEventListener('click', () => setLevel(currentLevel - 1));
  document.getElementById('btnZoomIn').addEventListener('click', () => setLevel(currentLevel + 1));

  document.addEventListener('keydown', (e) => {
    if (e.key === '+' || e.key === '=') setLevel(currentLevel + 1);
    if (e.key === '-' || e.key === '_') setLevel(currentLevel - 1);
    if (e.key >= '1' && e.key <= '5') setLevel(parseInt(e.key));
  });

  setLevel(1);
});
