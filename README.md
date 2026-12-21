# Folio

Convert local OpenAI Codex CLI `.jsonl` session histories into clean, readable PDFs—either in the browser or with a standalone offline Windows launcher.

All parsing and exporting happens locally. Your session files never leave your machine.

## Features

- **Browser Web App**
  - Drag and drop your `.codex/sessions` folder, individual `.jsonl` files, or attached images anywhere in the viewport.
  - Built-in **Demo Chat** to preview the layout without importing local files.
  - Search across session titles, IDs, workspace paths, and message bodies with live hit counts.
  - Sort sessions by **Newest**, **Oldest**, or **Most messages**, and toggle **Hide Subagents** to filter out `guardian` / subagent review logs.
  - Resizable split-pane workspace with live **PDF Preview** (`US Letter` / `A4`) and **Dark View** modes.
  - Clickable **Part 1 / Part 2** jump links for multi-file sessions.
  - Editable **PDF name** before opening the browser Print / Save-as-PDF dialog so you can choose the destination folder and filename.
  - Single-session **Export Markdown** and multi-session batch **Zip** export (`.md` or standalone `.html`).

- **Offline Windows Launcher (`codex_pdf.bat`)**
  - Requires no internet connection and no extra installs.
  - Uses built-in Windows PowerShell to scan `%USERPROFILE%\.codex\session_index.jsonl` and `%USERPROFILE%\.codex\sessions\**\*.jsonl`.
  - Lists sessions interactively, lets you toggle subagents, opens a native Windows Save dialog to pick the location and filename, and renders PDFs through any installed Chromium browser (Edge, Chrome, Brave, Vivaldi, Chromium, or Opera), falling back to printable HTML if none is found.

## Codex `.jsonl` Parsing

1. **Titles** — reads `session_index.jsonl` (`id`, `thread_name`, `updated_at`) when present; falls back to the first user message line or short session ID.
2. **Multi-file grouping** — groups files sharing the same `session_meta.payload.session_id` into one chat, sorts messages chronologically, deduplicates repeated items, and inserts `PART N` dividers across source files.
3. **Subagent filtering** — marks sessions with `payload.source.subagent` so they are hidden by default.
4. **Message extraction** — ignores raw `response_item` developer/system prompts (`AGENTS.md`, `<environment_context>`) and extracts `UserMessage` and `AgentMessage` turns from `event_msg` (`item_completed`), rendering `local_image` entries as inline previews (when image files are also imported) or monospace attachment badges.

## Local Development

```bash
npm install
npm run dev
```

Useful scripts:

```bash
npm run lint           # Type-check with tsc --noEmit
npm run sync:launcher  # Rebuild codex_pdf.bat and src/generated/codex_pdf.bat
npm run check:launcher # Verify launchers match shared CSS and PowerShell sources
npm run build          # Sync launcher and build static production bundle into dist/
```

Run unit tests:

```bash
npx tsx --test src/codexParser.test.ts src/markdown.test.ts src/zip.test.ts
```

## Launcher Sync

`scripts/sync_launcher.py` builds the desktop UI bundle (`FOLIO_DESKTOP_BUILD=1`), generates a monochrome `folio.ico`, embeds `src/scripts/FolioDesktop.cs` and `src/scripts/build_desktop.ps1`, enforces CRLF line endings, verifies all sections, and writes identical outputs to:

- `codex_pdf.bat`
- `src/generated/codex_pdf.bat` (bundled for the **Download** / **Download App** buttons)

## GitHub Pages Deployment

The app is built with relative asset paths (`base: './'`) and includes `.github/workflows/deploy.yml` for automated GitHub Pages deployment on pushes to `main` or `master`.

1. Open your GitHub repository **Settings → Pages**.
2. Under **Build and deployment → Source**, choose **GitHub Actions**.
3. Push to `main` or `master` (or trigger **Deploy to GitHub Pages** manually from the **Actions** tab).
