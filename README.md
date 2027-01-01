# StudioForge — Personal Video Editing Studio

A local-first, non-destructive, non-linear desktop video editor built for Windows using **Electron**, **React**, **TypeScript**, **Vite**, **Tailwind CSS**, **Zustand**, **WaveSurfer.js**, **sql.js**, and native **FFmpeg / FFprobe**.

Designed specifically to run reliably on personal Windows hardware (**8 GB RAM · Intel Core i3 · Intel integrated graphics**) without cloud accounts, telemetry, subscriptions, or external API dependencies.

---

## Core Capabilities

- **Media Import & Management:** Import video (`MP4, MOV, MKV, AVI, WebM, M4V`), audio (`MP3, WAV, AAC, FLAC, M4A, OGG`), and images (`JPG, PNG, WebP, GIF, BMP, TIFF`) via native dialogs or Windows Explorer drag-and-drop. FFprobe extracts exact metadata cached in local SQLite (`sql.js`) alongside disk-cached JPEG thumbnails and audio waveform peaks.
- **Multitrack Timeline Editing:** Video, Audio, and Text tracks with drag-and-drop placement, linked audio/video clips, horizontal/cross-track moving, snapping, left/right trimming, Razor (`C`) and Playhead (`Ctrl+K`) splitting, ripple delete, duplicate, copy/paste, clip join, freeze frames, markers, and Command-History Undo/Redo.
- **Proxy Editing & Hardware Optimization:** 1 heavy background job at a time via `CentralJobScheduler`, memory-pressure throttling, 360p/540p (`960x540` default)/720p H.264 proxies, and verified Intel Quick Sync Video (`h264_qsv`) capability detection with automatic `libx264` (`veryfast`) fallback.
- **Audio Mixing & Waveforms:** Cached FFmpeg peak arrays rendered with **WaveSurfer.js** and timeline peak strips, per-track gain/pan/mute/solo Audio Mixer, Master Output fader, live Stereo Peak Meter, fade-in/out, detach audio, and FFmpeg DSP filters (Bass/Treble EQ, High-Pass, Low-Pass, Compressor, Noise Gate, Echo, Loudness Normalize).
- **Effects, Transitions, Text & Keyframes:** Transform, crop, flip, reverse, color grading, blur, sharpen, vignette, grayscale, sepia, film grain, pixelate, RGB split, chroma key, `.cube`/`.3dl` 3D LUTs, 9 transition types, Title/Lower-Third presets, `.srt` subtitle import/export, and keyframe interpolation (`linear`, `ease-in`, `ease-out`, `ease-in-out`, Ken Burns).
- **Native FFmpeg Export & Crash Recovery:** Real `-filter_complex` rendering for MP4/MOV/MKV/WebM/MP3/WAV/AAC with live percentage/FPS/speed/ETA/cancel, overwrite confirmation, 60-second autosave recovery, cache cleanup, and portable project asset collection.

---

## Setup & Commands

```powershell
# 1. Install dependencies
npm install

# 2. Typecheck & build production bundles (dist/ + dist-electron/)
npm run build

# 3. Launch StudioForge desktop app
npm start

# 4. Development mode (Vite localhost + Electron)
npm run dev

# 5. Run unit & real FFmpeg render tests (Vitest)
npm test

# 6. Run Playwright Electron end-to-end tests
npm run test:e2e

# 7. Package Windows installer/portable build (uses electron-builder.yml)
npm run package:win
```

---

## Security & Local-First Design

- Zero logins, cloud databases, analytics, or external API requests.
- Electron renderer runs with `contextIsolation: true`, `nodeIntegration: false`, and `sandbox: true`.
- Imported local files and disk caches stream through an allowlisted `studioforge-media://` protocol with HTTP byte-range support (`Range: bytes=...`).
- All `ffmpeg` and `ffprobe` processes execute via `child_process.spawn` with explicit argument arrays (`shell: false`).
- See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and [DEVELOPMENT_STATUS.md](DEVELOPMENT_STATUS.md) for license notices and milestone status.
