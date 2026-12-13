/** Note persistence, folders and ordering, backed by localStorage. */

export const ALL_VIEW = "all";
export const TRASH_VIEW = "trash";

export interface NoteFolder {
  id: string;
  name: string;
  createdAt: number;
}

export interface Note {
  id: string;
  folderId: string;
  body: string;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
}

interface Snapshot {
  version: 2;
  notes: Note[];
  folders: NoteFolder[];
  selectedId: string | null;
  /** "all", "trash", or a folder id. */
  view: string;
}

export interface BackupSummary {
  notes: number;
  folders: number;
}

const STORAGE_KEY = "notes.v1";
const SAVE_DELAY = 250;
const MAX_FOLDER_NAME = 40;

const CHART_DEMO = [
  "### Charts",
  "",
  "Charts are [Chart.js](https://www.chartjs.org/) configs in a fenced `chart` block:",
  "",
  "```chart",
  "{",
  '  "type": "bar",',
  '  "data": {',
  '    "labels": ["Mon", "Tue", "Wed", "Thu", "Fri"],',
  '    "datasets": [',
  "      {",
  '        "label": "Focus (hours)",',
  '        "data": [3, 5, 2, 6, 4],',
  '        "backgroundColor": "#f2b705",',
  '        "borderRadius": 6',
  "      }",
  "    ]",
  "  },",
  '  "options": { "plugins": { "legend": { "display": false } } }',
  "}",
  "```",
].join("\n");

const CALC_DEMO = [
  "### Calculator",
  "",
  "Fenced `calc` blocks evaluate each line and show the result beside it. Variables persist down the block, and `ans` holds the previous result:",
  "",
  "```calc",
  "5 + 7",
  "",
  "a = 3",
  "b = 5",
  "",
  "c = b ^ a",
  "ans / 5",
  "```",
  "",
  "Functions (`sqrt`, `log`, `sin`, …), `PI`/`E`, comments (`# …`) and directives such as `:hex` or `:format frac` are supported too.",
].join("\n");

const EMBED_DEMO = [
  "### Embeds",
  "",
  "A paragraph containing only a link is embedded with oEmbed when the provider supports it:",
  "",
  "https://www.youtube.com/watch?v=aircAruvnKk",
  "",
  "Links wrapped in angle brackets, such as `<https://example.com>`, stay normal links.",
].join("\n");

const SEED_BODY = [
  "# Welcome to Notes",
  "",
  "A small, **Markdown**-first notes app that runs entirely in your browser. Everything is saved locally as you type.",
  "",
  "## Try it out",
  "",
  "- Type in the middle pane and the preview keeps up in real time",
  "- Open **Settings** at the bottom of the sidebar to switch themes",
  "- Press `Alt+N` for a new note, `⌘K` / `Ctrl+K` to search",
  "- Create folders with **+** next to *Folders*, then move notes with the folder button above the editor",
  "",
  "> Notes live in `localStorage`, so reloading the page never loses your work.",
  "",
  "### Checklists",
  "",
  "1. Live Markdown preview",
  "2. Dark, light and system themes",
  "3. Write something of your own",
  "",
  "- [x] Ship a single self-contained HTML file",
  "- [x] Keep the source small and dependency-free",
  "- [ ] Take a note",
  "",
  "### Code",
  "",
  "```ts",
  'type Note = { id: string; folderId: string; body: string };',
  "",
  "export function isFresh(note: Note, now = Date.now()): boolean {",
  "  return now - note.updatedAt < 5_000;",
  "}",
  "```",
  "",
  "### Math",
  "",
  "Inline AsciiMath such as $sum_(i=1)^n i = (n(n+1))/2$ renders as native MathML, and so do display blocks:",
  "",
  "$$",
  "int_0^1 x^2 dx = 1/3",
  "$$",
  "",
  "### Diagrams",
  "",
  "```mermaid",
  "graph TD",
  "  A[Write] --> B{Preview}",
  "  B -->|looks good| C[Ship]",
  "  B -->|needs work| A",
  "```",
  "",
  CHART_DEMO,
  "",
  CALC_DEMO,
  "",
  EMBED_DEMO,
  "",
  "### Shortcuts",
  "",
  "| Shortcut | Action |",
  "| :-- | :-- |",
  "| `Alt+N` | New note |",
  "| `⌘K` / `Ctrl+K` | Search |",
  "| `⌘B` / `Ctrl+B` | Bold |",
  "| `⌘I` / `Ctrl+I` | Italic |",
  "| `⌘\\ ` / `Ctrl+\\ ` | Toggle preview pane |",
  "| `⌘⇧\\ ` / `Ctrl+Shift+\\ ` | Toggle sidebar |",
  "| `⌘⇧P` / `Ctrl+Shift+P` | Full-screen preview |",
  "",
  "---",
  "",
  "That's it. Delete this note whenever you like.",
].join("\n");

const WELCOME_SIGNATURE = "That's it. Delete this note whenever you like.";
const OLD_THEME_HINT = "- Switch themes with **Auto / Light / Dark** in the sidebar";
const NEW_THEME_HINT = "- Open **Settings** at the bottom of the sidebar to switch themes";
const OLD_SEARCH_HINT = "- Press `Alt+N` for a new note, `⌘K` to search";
const NEW_SEARCH_HINT = "- Press `Alt+N` for a new note, `⌘K` / `Ctrl+K` to search";
const SHORTCUT_ROW_REPLACEMENTS: [string, string][] = [
  ["| `⌘K` | Search |", "| `⌘K` / `Ctrl+K` | Search |"],
  ["| `⌘B` | Bold |", "| `⌘B` / `Ctrl+B` | Bold |"],
  ["| `⌘I` | Italic |", "| `⌘I` / `Ctrl+I` | Italic |"],
  ["| `⌘\\ ` | Toggle preview pane |", "| `⌘\\ ` / `Ctrl+\\ ` | Toggle preview pane |"],
  ["| `⌘⇧\\ ` | Toggle sidebar |", "| `⌘⇧\\ ` / `Ctrl+Shift+\\ ` | Toggle sidebar |"],
  ["| `⌘⇧P` | Full-screen preview |", "| `⌘⇧P` / `Ctrl+Shift+P` | Full-screen preview |"],
];

/**
 * The welcome note doubles as a feature tour. When a demo section is added, notes that
 * came from an earlier version get it inserted once — only for the recognisably untouched
 * demo note, and only additively.
 */
function insertBefore(body: string, marker: string, block: string): string | null {
  const index = body.lastIndexOf(marker);
  if (index <= 0) return null;

  const before = body.slice(0, index).replace(/\s+$/, "");
  const after = body.slice(index);
  return `${before}\n\n${block}\n\n${after}`;
}

function upgradeWelcomeNote(note: Note): boolean {
  if (!note.body.startsWith("# Welcome to Notes")) return false;
  if (!note.body.includes(WELCOME_SIGNATURE)) return false;

  let body = note.body;
  let upgraded = false;

  if (body.includes(OLD_THEME_HINT)) {
    body = body.replace(OLD_THEME_HINT, NEW_THEME_HINT);
    upgraded = true;
  }

  if (body.includes(OLD_SEARCH_HINT)) {
    body = body.replace(OLD_SEARCH_HINT, NEW_SEARCH_HINT);
    upgraded = true;
  }

  for (const [oldRow, newRow] of SHORTCUT_ROW_REPLACEMENTS) {
    if (!body.includes(oldRow)) continue;
    body = body.replace(oldRow, newRow);
    upgraded = true;
  }

  if (!body.includes("### Charts")) {
    const anchor = body.includes("### Calculator")
      ? "### Calculator"
      : body.includes("### Embeds")
        ? "### Embeds"
        : body.includes("### Shortcuts")
          ? "### Shortcuts"
          : "---";
    const next = insertBefore(body, anchor, CHART_DEMO);
    if (next !== null) {
      body = next;
      upgraded = true;
    }
  }

  if (!body.includes("### Calculator")) {
    const anchor = body.includes("### Embeds")
      ? "### Embeds"
      : body.includes("### Shortcuts")
        ? "### Shortcuts"
        : "---";
    const next = insertBefore(body, anchor, CALC_DEMO);
    if (next !== null) {
      body = next;
      upgraded = true;
    }
  }

  if (!body.includes("### Embeds")) {
    const anchor = body.includes("### Shortcuts") ? "### Shortcuts" : "---";
    const next = insertBefore(body, anchor, EMBED_DEMO);
    if (next !== null) {
      body = next;
      upgraded = true;
    }
  }

  if (!upgraded) return false;
  note.body = body;
  note.updatedAt = Date.now();
  return true;
}

function uid(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function isFolder(value: unknown): value is NoteFolder {
  if (!value || typeof value !== "object") return false;
  const folder = value as Partial<NoteFolder>;
  return typeof folder.id === "string" && typeof folder.name === "string";
}

function isNote(value: unknown): value is Partial<Note> & { id: string; body: string } {
  if (!value || typeof value !== "object") return false;
  const note = value as Partial<Note>;
  return typeof note.id === "string" && typeof note.body === "string";
}

function normaliseFolder(folder: NoteFolder): NoteFolder {
  return {
    id: folder.id,
    name: folder.name.trim() || "Untitled Folder",
    createdAt: Number.isFinite(folder.createdAt) ? folder.createdAt : Date.now(),
  };
}

function normaliseNote(note: Partial<Note> & { id: string; body: string }, fallbackFolderId: string): Note {
  const createdAt = Number.isFinite(note.createdAt) ? (note.createdAt as number) : Date.now();
  return {
    id: note.id,
    folderId: typeof note.folderId === "string" ? note.folderId : fallbackFolderId,
    body: note.body,
    createdAt,
    updatedAt: Number.isFinite(note.updatedAt) ? (note.updatedAt as number) : createdAt,
    deletedAt: typeof note.deletedAt === "number" ? note.deletedAt : null,
  };
}

export class NotesStore {
  notes: Note[] = [];
  folders: NoteFolder[] = [];
  selectedId: string | null = null;
  view = ALL_VIEW;

  private saveTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.load();
  }

  /* ---------------------------------------------------------------- *
   * Loading & migration
   * ---------------------------------------------------------------- */

  private load(): void {
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(STORAGE_KEY);
    } catch {
      raw = null;
    }

    if (raw === null) {
      this.seed();
      return;
    }

    try {
      const parsed = JSON.parse(raw) as unknown;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        this.seed();
        return;
      }

      if (this.applySnapshot(parsed as Record<string, unknown>)) this.save();
    } catch {
      this.seed();
    }
  }

  /**
   * Replaces the in-memory store from a parsed snapshot, repairing missing folders,
   * unknown folder references and invalid views. Shared by startup and backup restore.
   */
  private applySnapshot(data: Record<string, unknown>): boolean {
    const folders: NoteFolder[] = [];
    const folderIds = new Set<string>();
    if (Array.isArray(data.folders)) {
      for (const value of data.folders) {
        if (!isFolder(value) || folderIds.has(value.id)) continue;
        folderIds.add(value.id);
        folders.push(normaliseFolder(value));
      }
    }

    // v1 snapshots (and stores whose folders were all deleted) get a default folder.
    if (folders.length === 0) folders.push({ id: uid(), name: "Notes", createdAt: Date.now() });
    const fallbackFolderId = folders[0]!.id;

    const notes: Note[] = [];
    const noteIds = new Set<string>();
    if (Array.isArray(data.notes)) {
      for (const value of data.notes) {
        if (!isNote(value) || noteIds.has(value.id)) continue;
        noteIds.add(value.id);

        const note = normaliseNote(value, fallbackFolderId);
        if (!folderIds.has(note.folderId)) note.folderId = fallbackFolderId;
        notes.push(note);
      }
    }

    this.folders = folders;
    this.notes = notes;

    let upgraded = false;
    for (const note of this.notes) upgraded = upgradeWelcomeNote(note) || upgraded;

    const legacyView = data.folder === TRASH_VIEW ? TRASH_VIEW : ALL_VIEW;
    const storedView = typeof data.view === "string" ? data.view : legacyView;
    this.view = this.isValidView(storedView) ? storedView : ALL_VIEW;

    const selected = typeof data.selectedId === "string" ? data.selectedId : null;
    this.selectedId =
      selected && this.notes.some((note) => note.id === selected && this.inView(note)) ? selected : null;
    this.ensureSelection();
    return upgraded;
  }

  private seed(): void {
    const now = Date.now();
    const folder: NoteFolder = { id: uid(), name: "Notes", createdAt: now };
    const note: Note = {
      id: uid(),
      folderId: folder.id,
      body: SEED_BODY,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };

    this.folders = [folder];
    this.notes = [note];
    this.selectedId = note.id;
    this.view = ALL_VIEW;
  }

  /* ---------------------------------------------------------------- *
   * Views & queries
   * ---------------------------------------------------------------- */

  isValidView(view: string): boolean {
    return view === ALL_VIEW || view === TRASH_VIEW || this.folders.some((folder) => folder.id === view);
  }

  /** The folder currently being viewed, or null for All Notes / Recently Deleted. */
  currentFolderId(): string | null {
    if (this.view === ALL_VIEW || this.view === TRASH_VIEW) return null;
    return this.view;
  }

  folderName(id: string): string {
    return this.folders.find((folder) => folder.id === id)?.name ?? "Notes";
  }

  inView(note: Note): boolean {
    if (this.view === TRASH_VIEW) return note.deletedAt !== null;
    if (note.deletedAt !== null) return false;
    if (this.view === ALL_VIEW) return true;
    return note.folderId === this.view;
  }

  visible(query = ""): Note[] {
    const needle = query.trim().toLowerCase();

    // With a search term, look across every folder in the current context.
    const searching = needle.length > 0;
    const candidates = this.notes.filter((note) => {
      if (this.view === TRASH_VIEW) return note.deletedAt !== null;
      if (note.deletedAt !== null) return false;
      if (searching || this.view === ALL_VIEW) return true;
      return note.folderId === this.view;
    });

    const filtered = searching ? candidates.filter((note) => note.body.toLowerCase().includes(needle)) : candidates;

    return filtered.sort((a, b) => {
      const aKey = this.view === TRASH_VIEW ? (a.deletedAt ?? 0) : a.updatedAt;
      const bKey = this.view === TRASH_VIEW ? (b.deletedAt ?? 0) : b.updatedAt;
      return bKey - aKey;
    });
  }

  active(): Note | null {
    if (!this.selectedId) return null;
    return this.notes.find((note) => note.id === this.selectedId) ?? null;
  }

  counts(): { notes: number; trash: number } {
    let notes = 0;
    let trash = 0;
    for (const note of this.notes) {
      if (note.deletedAt === null) notes += 1;
      else trash += 1;
    }
    return { notes, trash };
  }

  folderCounts(): Record<string, number> {
    const counts: Record<string, number> = {};
    for (const folder of this.folders) counts[folder.id] = 0;
    for (const note of this.notes) {
      if (note.deletedAt !== null) continue;
      counts[note.folderId] = (counts[note.folderId] ?? 0) + 1;
    }
    return counts;
  }

  ensureSelection(): void {
    const visible = this.visible();
    if (this.selectedId && visible.some((note) => note.id === this.selectedId)) return;
    this.selectedId = visible[0]?.id ?? null;
  }

  /* ---------------------------------------------------------------- *
   * Mutations
   * ---------------------------------------------------------------- */

  select(id: string | null): void {
    this.selectedId = id;
    this.ensureSelection();
    this.save();
  }

  setView(view: string): void {
    if (!this.isValidView(view) || this.view === view) return;
    this.view = view;
    this.ensureSelection();
    this.save();
  }

  create(): Note {
    const folderId = this.currentFolderId() ?? this.folders[0]!.id;
    const now = Date.now();
    const note: Note = { id: uid(), folderId, body: "", createdAt: now, updatedAt: now, deletedAt: null };

    this.notes.push(note);
    this.selectedId = note.id;
    if (this.view === TRASH_VIEW) this.view = folderId;
    this.save();
    return note;
  }

  updateBody(id: string, body: string): void {
    const note = this.notes.find((candidate) => candidate.id === id);
    if (!note || note.body === body) return;
    note.body = body;
    note.updatedAt = Date.now();
    this.save();
  }

  trash(id: string): void {
    const note = this.notes.find((candidate) => candidate.id === id);
    if (!note || note.deletedAt !== null) return;
    note.deletedAt = Date.now();
    this.ensureSelection();
    this.save();
  }

  restore(id: string): void {
    const note = this.notes.find((candidate) => candidate.id === id);
    if (!note) return;

    note.deletedAt = null;
    note.updatedAt = Date.now();
    this.view = this.folders.some((folder) => folder.id === note.folderId) ? note.folderId : this.folders[0]!.id;
    this.selectedId = note.id;
    this.save();
  }

  destroy(id: string): void {
    this.notes = this.notes.filter((note) => note.id !== id);
    if (this.selectedId === id) this.selectedId = null;
    this.ensureSelection();
    this.save();
  }

  emptyTrash(): void {
    this.notes = this.notes.filter((note) => note.deletedAt === null);
    this.ensureSelection();
    this.save();
  }

  /* ---------------------------------------------------------------- *
   * Folders
   * ---------------------------------------------------------------- */

  private uniqueFolderName(name: string, ignoreId?: string): string {
    const base = name.trim().slice(0, MAX_FOLDER_NAME) || "New Folder";
    let candidate = base;
    let suffix = 2;
    while (this.folders.some((folder) => folder.id !== ignoreId && folder.name === candidate)) {
      candidate = `${base} ${suffix}`;
      suffix += 1;
    }
    return candidate;
  }

  createFolder(name: string): NoteFolder {
    const folder: NoteFolder = {
      id: uid(),
      name: this.uniqueFolderName(name),
      createdAt: Date.now(),
    };

    this.folders.push(folder);
    this.view = folder.id;
    this.selectedId = null;
    this.ensureSelection();
    this.save();
    return folder;
  }

  renameFolder(id: string, name: string): void {
    const folder = this.folders.find((candidate) => candidate.id === id);
    if (!folder) return;

    const trimmed = name.trim().slice(0, MAX_FOLDER_NAME);
    if (!trimmed || trimmed === folder.name) return;

    folder.name = this.uniqueFolderName(trimmed, id);
    this.save();
  }

  /** Deletes a folder and moves any notes it contains to Recently Deleted. */
  deleteFolder(id: string): void {
    if (!this.folders.some((folder) => folder.id === id)) return;

    const now = Date.now();
    for (const note of this.notes) {
      if (note.folderId === id && note.deletedAt === null) note.deletedAt = now;
    }

    this.folders = this.folders.filter((folder) => folder.id !== id);
    if (this.folders.length === 0) {
      this.folders.push({ id: uid(), name: "Notes", createdAt: now });
    }

    if (this.view === id) this.view = ALL_VIEW;
    this.ensureSelection();
    this.save();
  }

  moveNote(id: string, folderId: string): void {
    const note = this.notes.find((candidate) => candidate.id === id);
    if (!note || note.folderId === folderId) return;
    if (!this.folders.some((folder) => folder.id === folderId)) return;

    note.folderId = folderId;
    note.updatedAt = Date.now();
    this.view = folderId;
    this.selectedId = note.id;
    this.save();
  }

  /* ---------------------------------------------------------------- *
   * Persistence
   * ---------------------------------------------------------------- */

  private snapshot(): string {
    const data: Snapshot = {
      version: 2,
      notes: this.notes,
      folders: this.folders,
      selectedId: this.selectedId,
      view: this.view,
    };
    return JSON.stringify(data);
  }

  /** A portable, human-readable copy of every note and folder. */
  exportBackup(): string {
    return JSON.stringify(
      {
        app: "notes",
        version: 2,
        exportedAt: new Date().toISOString(),
        notes: this.notes,
        folders: this.folders,
        selectedId: this.selectedId,
        view: this.view,
      },
      null,
      2,
    );
  }

  /** Replaces the current notes and folders with a previously exported backup. */
  importBackup(raw: string): BackupSummary {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new Error("This file is not valid JSON.");
    }

    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("This file does not look like a Notes backup.");
    }

    const data = parsed as Record<string, unknown>;
    if (data.app !== undefined && data.app !== "notes") {
      throw new Error("This file does not look like a Notes backup.");
    }
    if (data.version !== undefined && data.version !== 1 && data.version !== 2) {
      throw new Error("This backup was made by an unsupported version of Notes.");
    }
    if (!Array.isArray(data.notes)) {
      throw new Error("This backup does not contain a notes list.");
    }
    if (data.notes.length > 0 && !data.notes.some(isNote)) {
      throw new Error("This backup does not contain any valid notes.");
    }

    if (this.saveTimer !== null) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }

    this.applySnapshot(data);
    this.flush();
    return { notes: this.notes.length, folders: this.folders.length };
  }

  save(): void {
    if (this.saveTimer !== null) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.flush();
    }, SAVE_DELAY);
  }

  flush(): void {
    if (this.saveTimer !== null) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    try {
      localStorage.setItem(STORAGE_KEY, this.snapshot());
    } catch {
      // Storage can be full or blocked (private mode); the app keeps working in memory.
    }
  }
}
