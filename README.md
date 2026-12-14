# Notes

An Apple Notes–inspired, Markdown-first notes app. Type in the middle pane and the
rendered note updates in the right pane as you go. Everything is stored locally, and
the whole app compiles down to **one self-contained `index.html`** — no CDN, no fonts
to fetch, no server.

![Light theme](docs/screenshot-light.png)

## Quick start

```sh
bun install
bun run build      # writes dist/index.html
```

Open `dist/index.html` directly in a browser — that single file is the entire app.

For development:

```sh
bun run dev        # http://localhost:4173, rebuilds on every reload
bun run build --dev # unminified build, easier to read
bun test           # Markdown + store unit tests
bun run typecheck  # tsc --noEmit
```

## Features

- **Four panes, one window** — folders sidebar, notes list, Markdown source, live preview.
- **Folders** — create, rename, delete and move notes between them; deleting a folder
  sends its notes to Recently Deleted rather than destroying them.
- **Math** — AsciiMath inline (`$...$`), display blocks (`$$...$$`) and fenced `asciimath`
  blocks, rendered as native MathML — no web fonts, and the maths inherits the note's colour.
- **Diagrams** — fenced `mermaid` blocks rendered by the bundled Mermaid (flowcharts,
  sequence, class, state, ER, gantt, pie and the rest), themed to match and cached so
  typing elsewhere does not re-render them.
- **Charts** — fenced `chart` blocks containing a JSON Chart.js config, drawn on canvas
  with the app's theme colours and scaling to the pane.
- **Calculator** — fenced `calc` blocks evaluate arithmetic, variables, functions and
  `ans` line by line, showing each result beside the expression.
- **Embeds** — a paragraph containing only a URL is replaced with the provider's oEmbed
  iframe (YouTube, Vimeo and other providers), falling back to the normal link when the
  provider is unsupported or the request fails.
- **Preview on your terms** — hide the preview pane when you only want to write
  (`⌘\`, remembered across reloads), or expand it into a distraction-free full-screen
  reader (`⌘⇧P`, `Esc` to exit).
- **Layout toggles** — the folders sidebar and notes list can be hidden too (`⌘⇧\`), so the
  editor and preview can take the whole window; each toggle's state is remembered.
- **Resizable panes** — drag the divider between folders, notes, editor and preview to set
  each width; the layout is remembered per browser and double-clicking a divider resets it.
- **Live preview** rendered on every keystroke with block-level DOM updates: only changed
  blocks are replaced, so unchanged diagrams, charts and embeds keep their state, with
  proportional scroll sync from the editor to the preview.
- **Themes** — System (follows the OS via `prefers-color-scheme`), Light, Dark. Open
  **Settings** from the bottom of the sidebar to choose one. The theme is applied before
  first paint, so there is no flash of the wrong colours.
- **Local-first storage** — notes are persisted to `localStorage` with a debounced
  write, plus a flush on tab close/hide.
- **Backup & restore** — download all notes and folders as a JSON file from Settings,
  and restore a previous backup when you need to move or recover your notes.
- **Export** — download the Markdown source or the rendered preview as a standalone HTML
  file, with the app styles and light/dark Mermaid diagrams inlined; charts stay
  interactive through an inlined Chart.js runtime.
- **Recently Deleted** — soft delete, restore, delete forever, empty trash.
- **Search** across all note text, plus a formatting toolbar, list auto-continuation,
  word count, and Markdown file export. Searching looks across every folder, while
  browsing stays inside the folder you picked.
- **Responsive** — at narrower widths the folders become a drawer, and on phones the
  editor and preview become Edit/Preview tabs.
- **No runtime dependencies** — the Markdown renderer, highlighter, AsciiMath and Mermaid
  are all inlined, so the app itself makes no network requests. Standalone URL lines that
  support oEmbed fetch their embed directly from the provider.

<p align="center">
  <img src="docs/screenshot-dark.png" alt="Dark theme" width="49%" />
  <img src="docs/screenshot-mobile.png" alt="Mobile preview" width="24%" />
</p>

<p align="center">
  <img src="docs/screenshot-focus.png" alt="Full-screen preview" width="80%" />
</p>

## Folder basics

- **Create** — click `+` next to *Folders* or the **New Folder** row at the top of the list,
  type a name, press `Enter`.
- **Rename / delete** — hover a folder row for its pencil and trash buttons. Deleting asks for
  confirmation and moves that folder's notes to Recently Deleted.
- **Move a note** — open the folder button above the editor and pick a destination. The note
  moves there and the app switches to that folder.
- **All Notes** is a smart view across every folder; **Recently Deleted** is the trash.
- New notes are created in the folder you are currently viewing (or the first folder from
  *All Notes*). Folders are flat — there is no nesting.
- **Empty folders** — opening one gives you a blank editor. Just start typing: the note is
  created in that folder, no button press needed.

## Math, diagrams and charts

**AsciiMath** ([asciimath.org](https://asciimath.org/)):

| Syntax | Result |
| --- | --- |
| `$sum_(i=1)^n i$` | inline math |
| `$$ ... $$` | display math (one line or several) |
| a fenced block tagged `asciimath` | display math |
| `\$5` | a literal dollar sign |

Expressions are converted to Presentation MathML, so they need no fonts or stylesheets and
follow the text colour. Malformed expressions fall back to showing the source.

**Mermaid** ([mermaid.js.org](https://mermaid.js.org/)):

- Write a fenced block tagged `mermaid`.
- Uses Mermaid's **classic** renderer (Mermaid 12's default “neo” look is newer and less
  consistent across browsers) and measures labels in an isolated off-screen container, so
  the app's CSS cannot influence diagram geometry.
- Diagrams keep their natural size and are only scaled down when they do not fit the
  pane; flowchart nodes hug their labels (Mermaid's default 120 px minimum node width made
  small charts unnecessarily massive).
- Diagrams render a moment after you stop typing (200 ms) and are cached per theme, so
  editing text elsewhere never re-renders an unchanged diagram.
- Invalid diagrams show Mermaid's error message inline instead of breaking the preview.
- `securityLevel: "strict"` is used, so labels are sanitised.

![Math and diagrams](docs/screenshot-math.png)

**Chart.js** ([chartjs.org](https://www.chartjs.org/)):

Write a fenced block tagged `chart` containing a normal Chart.js config as JSON:

| Part | Behaviour |
| --- | --- |
| container | full pane width, 320 px tall (`maintainAspectRatio: false`) |
| theme | tick/label and grid colours follow light/dark automatically |
| animation | off by default, so edits don't replay it — set `options.animation` to re-enable |
| errors | invalid JSON or an unusable config shows the error inline |

```json
{
  "type": "bar",
  "data": {
    "labels": ["Mon", "Tue", "Wed"],
    "datasets": [{ "label": "Focus (h)", "data": [3, 5, 2], "backgroundColor": "#f2b705" }]
  }
}
```

![Chart.js blocks](docs/screenshot-charts.png)

**Calculator**:

Write a fenced block tagged `calc`. Each line is evaluated in order and its result appears
beside it; errors stay inline and do not stop later lines.

```calc
# variables, comments and ans
a = 3
b = 5
c = b ^ a
ans / 5
```

Supported syntax: `+ - * / ^`, parentheses, postfix `!`, `mod`, the functions `sqrt`,
`log`, `ln`, `exp`, `abs`, `sin`, `cos`, `tan`, `asin`, `acos` and `atan`, the constants
`PI` and `E`, binary/octal/hex literals (`0b`, `0o`, `0x`), comments starting with `#`,
and `ans` for the previous result. Directives include `:bin`, `:oct`, `:hex`, `:dec`,
`:base N`, and `:format norm|fix|sci|frac|imp [parameter]`. Results use up to 16
significant digits so ordinary decimal arithmetic does not show floating-point noise.

**oEmbed embeds**:

A paragraph that contains only a bare URL is matched against the provider list from
[oembed.com](https://oembed.com/providers.json). Supported providers are replaced with an
iframe (or photo), while unsupported URLs remain normal links. Angle-bracket autolinks
such as `<https://example.com>` stay links, since the line contains more than just the URL.

```text
https://www.youtube.com/watch?v=aircAruvnKk
```

Only iframe and photo oEmbed responses are rendered; script-based embeds fall back to
links. The provider list is bundled and gzip-compressed, but the embed request goes
directly to the provider — so it needs network access and provider CORS support.

## Backup and restore

Open **Settings** at the bottom of the sidebar and use the **Backup** section:

- **Download backup** saves every note, folder, trashed note and the current selection as
  `notes-backup-YYYY-MM-DD.json`.
- **Restore backup…** loads a previous backup and replaces the notes and folders currently
  stored in this browser.

Backups are plain JSON and stay on your machine unless you move the file yourself.

## Exporting

The editor header downloads the **Markdown source**, while the preview header downloads the
**rendered preview** as one standalone HTML file. The HTML export inlines the app's CSS,
includes the app favicon and light/dark Mermaid diagrams. Charts are mounted by an inlined,
compressed Chart.js runtime, so they remain interactive (tooltips, legend toggles, etc.) and
adapt to theme changes. The exported file follows the viewer's `prefers-color-scheme`
setting, including when it changes after the file was saved. Remote images and oEmbed
iframes still load from their original URLs. Files without charts need no JavaScript at all.

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `Alt+N` | New note |
| `⌘K` / `Ctrl+K` | Focus search |
| `⌘B` / `Ctrl+B` | Bold |
| `⌘I` / `Ctrl+I` | Italic |
| `⌘\` / `Ctrl+\` | Show / hide the preview pane |
| `⌘⇧\` / `Ctrl+Shift+\` | Show / hide the folders sidebar and notes list |
| `⌘⇧P` / `Ctrl+Shift+P` | Full-screen preview |
| `Tab` | Indent by two spaces |
| `Enter` | Continue the current list (empty item exits the list) |
| `Esc` | Exit full-screen preview, clear search, close popovers and drawers |
| `←` / `→` on a focused divider | Resize that pane by 16 px (`⇧` for 64 px) |
| Double-click a divider | Reset the pane widths |

## Markdown support

Headings (ATX and setext), bold/italic/strikethrough, inline code, fenced code blocks
with lightweight highlighting for JS/TS, JSON, CSS, HTML, Python, shell, SQL, Go, Rust,
Java and more, links, images, autolinks, bare URLs, blockquotes, nested ordered and
bullet lists, task lists, tables with alignment, horizontal rules, AsciiMath, Mermaid,
Chart.js, calculator blocks and oEmbed embeds for standalone URLs.

Deliberate choices:

- **Raw HTML is escaped**, never injected — a note can't execute scripts.
- **Single newlines become line breaks**, which is what you expect when writing notes.
- Checkboxes in the preview are read-only; edit the `[x]` / `[ ]` in the source.

## How it is built

```mermaid
flowchart LR
  A[src/index.html<br/>shell] --> D[build.ts]
  B[src/styles.css] --> D
  C[src/main.ts<br/>Bun.build] --> D
  D --> E[dist/index.html<br/>inline JS + CSS]
```

```mermaid
flowchart TD
  M[main.ts<br/>view controller] --> S[store.ts<br/>localStorage notes]
  M --> K[markdown.ts<br/>renderer + highlighter]
  M --> T[theme.ts<br/>system / light / dark]
```

`build.ts` bundles `src/main.ts` with `Bun.build`, then substitutes the resulting
JavaScript and `src/styles.css` into the `/*__CSS__*/` and `/*__JS__*/` placeholders in
`src/index.html`. The favicon (`src/favicon.svg`) is inlined as a `data:` URI, so the page
never requests a separate icon file. Closing `</script>` sequences are escaped so the
inline bundle can never terminate its own tag.

Mermaid's official UMD build (bundling its ESM build with Bun produces a bundle that
hangs in Chromium), Chart.js's and the oEmbed provider list are substituted through
`/*__MERMAID__*/`, `/*__CHARTJS__*/` and `/*__OEMBED__*/` after the app script. The large
assets are gzip-compressed and stored as base64 in inert
`<script type="application/gzip;base64">` blocks. `src/assets.ts` inflates and starts
scripts on demand (preloading while the preview debounce runs), so the app boots without
parsing vendor code it may never use.

| Command | Output |
| --- | --- |
| `bun run build` | ~2.3 MB, diagrams + charts + embeds included |
| `bun run build --no-mermaid` | ~217 kB, diagram blocks show an explanatory error |

```
src/
  index.html   layout + inline theme bootstrap
  favicon.svg  app icon, inlined by build.ts as a data URI
  styles.css   design tokens (light/dark) + all UI styles
  main.ts      editor, list, folders, preview modes, search, trash, shortcuts
  layout.ts    resizable pane widths, clamping and persistence
  markdown.ts  dependency-free Markdown renderer with highlighting
  calc.ts      calculator parser, evaluator and block renderer
  html.ts      shared HTML escaping
  math.ts      AsciiMath → MathML (via the asciimath package)
  assets.ts    inflates and starts the gzip+base64 vendor bundles
  oembed.ts    oEmbed provider matching and embed resolution
  oembed-providers.json  provider list from oembed.com, compressed into the build
  diagrams.ts  Mermaid wrapper: theme setup and async rendering
  charts.ts    Chart.js wrapper: theme defaults and async mounting
  store.ts     notes + folders, ordering, migration, debounced persistence
  theme.ts     theme mode resolution and system sync
tests/
  calc.test.ts
  markdown.test.ts
  oembed.test.ts
  store.test.ts
```

## Notes and limitations

- Storage is per browser profile and per origin. Opening `dist/index.html` from disk
  (`file://`) and from a local server are different origins, so they keep separate notes.
  Snapshots from earlier versions (before folders existed) are migrated automatically into
  a default “Notes” folder.
- No sync, accounts, or encryption — notes live unencrypted in `localStorage`.
- Mermaid is ~2.1 MB of the build (gzip+base64; ~5.3 MB once inflated) and Chart.js is
  ~90 kB (gzip+base64; ~205 kB once inflated). Both are inflated on first use, which
  needs `DecompressionStream` (Chrome 80+, Firefox 113+, Safari 16.4+).
  `bun run build --no-mermaid` keeps the file small and shows an explanatory error in
  place of diagrams.
- oEmbed embeds require network access and CORS support from the provider. When either is
  unavailable, or when the response is a script-based embed rather than an iframe/photo,
  the original link is kept.
- Chart blocks are JSON, so configs cannot contain JS callbacks or formatters; charts are
  a fixed 320 px tall and re-created when the preview re-renders.
- Math is AsciiMath, not LaTeX (ASCIIMathML understands a small amount of TeX syntax).
- Undo history is whatever the browser keeps for the textarea; toolbar actions that
  rewrite the buffer may not be undoable.

## Donate

<https://paypal.me/mindaslab>
