# StudioForge — Personal Video Editing Studio

A local-first, non-destructive, non-linear desktop video editor built for Windows using **Electron**, **React**, **TypeScript**, **Vite**, **Tailwind CSS**, **Zustand**, and native **FFmpeg / FFprobe**.

Designed specifically to run reliably on personal Windows hardware (**8 GB RAM · Intel Core i3 · Intel integrated graphics**) without cloud accounts, telemetry, subscriptions, or external API dependencies.

---

## Architecture Overview

StudioForge enforces a strict separation between the desktop runtime, the React UI, and media processing:

1. **Electron Main Process (`electron/`)**
   - Manages window lifecycle (`electron/main.ts`), single-instance locking, native file/folder/save dialogs (`electron/ipc/dialogHandlers.ts`), and system telemetry (`electron/services/system/resourceMonitor.ts`).
   - Serves imported local media files and disk-cached thumbnails over an allowlisted `studioforge-media://` protocol with HTTP `Range` byte streaming (never loading whole videos into RAM).
   - Runs native `ffmpeg` and `ffprobe` via `child_process.spawn` with argument arrays (`shell: false`) for metadata probing and background JPEG thumbnail caching (`electron/services/media/`, `electron/services/thumbnails/`, `electron/services/ffprobe/`).
   - Persists media metadata cache and recent `.sfproj` projects locally in SQLite (`sql.js`) under Electron `userData`.
   - Includes a central background job scheduler (`electron/services/system/jobScheduler.ts`) limited to **1 heavy job at a time** with memory-pressure throttling.
2. **Preload Security Boundary (`electron/preload.ts`)**
   - Uses `contextIsolation: true`, `nodeIntegration: false`, and `sandbox: true`.
   - Exposes only the typed `window.studioforge` bridge validated by `electron/ipc/validators.ts` plus `webUtils.getPathForFile` for desktop drag-and-drop.
3. **Renderer Workspace (`src/`)**
   - Dark charcoal NLE studio inspired by Premiere Pro, DaVinci Resolve, and CapCut (`src/components/`).
   - State managed with **Zustand** and an explicit **Command/History** undo/redo engine (`src/engine/timeline/commandHistory.ts`).
   - Integer frame-accurate timeline clip operations (`src/engine/timeline/clipOperations.ts`) supporting drag-drop placement, trimming, razor/playhead splitting, ripple deletion, snapping, and baseline HTML5 multi-layer preview.

---

## Prerequisites

- **Windows 10 / 11**
- **Node.js** `v20+` and **npm** `10+`
- **FFmpeg** & **FFprobe** available on `PATH` (or in `C:\ffmpeg\bin\`, or via `STUDIOFORGE_FFMPEG_PATH` / `STUDIOFORGE_FFPROBE_PATH`)

---

## Setup & Commands

```powershell
# 1. Install dependencies
npm install

# 2. Run in development mode (Vite localhost + Electron window)
npm run dev

# 3. Typecheck both renderer and Electron bundles
npm run typecheck

# 4. Run unit tests (Vitest)
npm test

# 5. Build production bundles (dist/ + dist-electron/)
npm run build

# 6. Run built Electron desktop app
npm start

# 7. Run Playwright Electron end-to-end verification
npm run test:e2e
```

---

## Local-First & Security Guarantees

- Zero cloud databases, logins, analytics, or external network requests.
- Non-destructive editing design: original media files are never altered.
- Strict Electron sandboxing (`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`), origin verification on every IPC call, and sanitized dialog/path handling.

---

## Third-Party Tool Notices

- Video/audio probing and rendering rely on locally installed **FFmpeg** and **FFprobe** binaries (external processes invoked via `child_process.spawn`).
