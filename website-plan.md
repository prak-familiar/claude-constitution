# Constitution Diff Viewer — Website Technical Plan

## Overview

A web application that lets visitors read Anthropic's Claude constitution side-by-side with its reinterpretation under a given philosophy (starting with Phil-China), with every difference highlighted at the word level. The site is designed to be extended to multiple philosophies over time.

---

## Data Layer

### Source files (already produced)

| File | Description |
|------|-------------|
| `claude-constitution-clean.md` | Original Anthropic constitution |
| `claude-constitution-phil-china.md` | Phil-China reinterpretation |
| `constitution-diff.patch` | Standard unified diff (line-level) |
| `constitution-diff.json` | Word-level diff in structured JSON |

### JSON diff schema

```json
{
  "source": "claude-constitution-clean.md",
  "target": "claude-constitution-phil-china.md",
  "philosophy": "Phil-China (Marxist-Confucian hybrid)",
  "diff": [
    {
      "type": "unchanged",
      "line_orig": 1,
      "line_new": 1,
      "text": "# Preface"
    },
    {
      "type": "modified",
      "line_orig": 60,
      "line_new": 60,
      "original": [
        { "type": "unchanged", "text": "it's a " },
        { "type": "removed",   "text": "calculated bet on our part" },
        { "type": "unchanged", "text": "—" }
      ],
      "modified": [
        { "type": "unchanged", "text": "it's a " },
        { "type": "added",     "text": "historically necessary vanguard role" },
        { "type": "unchanged", "text": "—" }
      ]
    },
    {
      "type": "removed",
      "line_orig": 61,
      "text": "..."
    },
    {
      "type": "added",
      "line_new": 61,
      "text": "..."
    }
  ]
}
```

The JSON is the single source of truth for the website renderer. No server-side processing is required.

---

## Architecture

### Recommended stack

**Static site (no backend required):**
- **React** (Vite or Next.js static export)
- **Tailwind CSS** for styling
- **`constitution-diff.json`** fetched at build time or runtime from a CDN/public folder
- Deployed to Vercel, Netlify, or GitHub Pages

This keeps the site zero-cost, fully auditable, and trivially forkable for adding new philosophies.

---

## Core Components

### 1. `DiffViewer`

The main component. Accepts the parsed JSON diff and renders the side-by-side or inline view.

```
Props:
  diffData: DiffEntry[]       — the parsed diff array
  viewMode: 'sidebyside' | 'inline'
  showUnchanged: boolean       — toggle to collapse unchanged sections
  activeSection: string | null — highlights a specific document section
```

**Rendering logic:**

- Iterate `diffData` entry by entry
- For `unchanged` entries: render plain text (collapsible if `showUnchanged` is false)
- For `modified` entries:
  - Left panel: render `original` token array, wrapping `type: 'removed'` tokens in `<del>` styled red/strikethrough
  - Right panel: render `modified` token array, wrapping `type: 'added'` tokens in `<ins>` styled green/highlight
- For `removed` entries: show only in left panel with red background
- For `added` entries: show only in right panel with green background
- Collapsed unchanged runs should show a `... N unchanged lines ...` expander

### 2. `PhilosophySelector`

A dropdown or tab bar for selecting which philosophy reinterpretation to view. Initially just Phil-China; designed to accept additional philosophy JSON files.

```
Props:
  philosophies: { id, label, file }[]
  selected: string
  onChange: (id: string) => void
```

### 3. `SectionNav`

A sticky sidebar or top nav listing the document's major sections. Clicking a section jumps the diff view to that section and highlights it.

```
Sections derived from lines where type === 'unchanged' and text starts with '# ' or '## '
```

### 4. `DiffStats`

A summary bar showing:
- Total lines
- Lines changed (count + percentage)
- Words changed (count + percentage)
- Which sections had the most changes (heatmap bar)

### 5. `ViewToggle`

Switches between:
- **Side-by-side**: Original left, Modified right, synchronized scrolling
- **Inline**: Both versions interleaved, GitHub-PR style

---

## Visual Design

### Color conventions (consistent with GitHub / standard diff tools)

| State | Background | Text |
|-------|-----------|------|
| Removed word/span | `#ffeef0` | `#cb2431` with strikethrough |
| Added word/span | `#e6ffed` | `#22863a` |
| Removed line | `#fff5f7` | normal |
| Added line | `#f0fff4` | normal |
| Unchanged | white | normal |
| Collapsed block | `#f6f8fa` | `#6a737d` italic |

### Typography

- Document body: `Georgia` or `Charter` — reading typeface appropriate for long-form text
- Section headers: keep markdown heading hierarchy (h1/h2/h3)
- Code blocks: `monospace`, preserved exactly

### Layout

```
┌─────────────────────────────────────────────────────────┐
│  [Logo]  Constitution Diff Viewer        [Philosophy ▼]  │
├──────────────┬──────────────────────────────────────────┤
│ Section Nav  │  [Side-by-side ▾]  [Show unchanged ☑]   │
│              ├──────────────────┬──────────────────────┤
│ # Preface    │ Original         │ Phil-China           │
│ # Overview   │                  │                      │
│ # Being      │  ... text ...    │  ... text ...        │
│   helpful    │                  │                      │
│ # Ethical    │ ~~calculated~~   │ historically         │
│ # Safe       │ ~~bet~~          │ necessary            │
│ # Nature     │                  │ vanguard role        │
│ # Conclusion ├──────────────────┴──────────────────────┤
│              │  Stats: 1,174 changed / 3,431 total     │
└──────────────┴─────────────────────────────────────────┘
```

---

## Extending to Multiple Philosophies

To add a new philosophy (e.g., Phil-India, Phil-USA):

1. Produce `claude-constitution-phil-india.md` using the same rewrite process
2. Run the diff generation script to produce `constitution-diff-phil-india.json`
3. Add an entry to the `philosophies` config array in the site:
   ```js
   { id: 'phil-india', label: 'Phil-India (Dharmic Ethics)', file: '/data/constitution-diff-phil-india.json' }
   ```
4. No other code changes needed — `PhilosophySelector` and `DiffViewer` handle the rest

---

## Performance Considerations

- `constitution-diff.json` is ~2-3 MB; lazy-load sections on scroll (virtual rendering with `react-virtual` or `@tanstack/virtual`)
- Pre-collapse unchanged lines by default — shows only the ~34% of the document that changed on initial load
- Use `useMemo` to avoid re-tokenizing the diff on every render

---

## Accessibility

- `<del>` and `<ins>` elements for semantic diff marking (screen reader compatible)
- High-contrast mode: replace color-only diff indicators with `−` / `+` gutter markers
- Keyboard navigation through sections

---

## Suggested Repository Structure

```
constitution-diff-viewer/
├── public/
│   └── data/
│       ├── constitution-diff-phil-china.json
│       └── claude-constitution-clean.md   (for download)
├── src/
│   ├── components/
│   │   ├── DiffViewer.jsx
│   │   ├── DiffLine.jsx
│   │   ├── PhilosophySelector.jsx
│   │   ├── SectionNav.jsx
│   │   ├── DiffStats.jsx
│   │   └── ViewToggle.jsx
│   ├── hooks/
│   │   └── useDiffData.js
│   ├── App.jsx
│   └── main.jsx
├── package.json
└── vite.config.js
```

---

## Recommended Libraries

| Purpose | Library |
|---------|---------|
| Virtual scrolling | `@tanstack/react-virtual` |
| Markdown rendering | `react-markdown` + `remark-gfm` |
| Styling | Tailwind CSS |
| Routing (multi-philosophy) | React Router or Next.js |
| Deployment | Vercel (free tier) |

---

## Next Steps

1. **Produce Phil-India and Phil-USA rewrites** using the same pipeline to have three philosophy comparisons at launch
2. **Build the React app** using this spec — the DiffViewer component is the core, estimated 2-3 days
3. **Add a `?highlight=section` URL parameter** so specific sections can be linked directly
4. **Consider a "change density" heatmap** in the section nav — sections with more changes get a darker indicator bar, letting readers immediately see where each philosophy diverges most from the original
