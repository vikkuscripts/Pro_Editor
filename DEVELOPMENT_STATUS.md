# StudioForge — Development Status

Last updated: Milestones 1–3 Complete + Baseline Media Preview Active

## Milestone Progress Summary

| Milestone | Scope | Status |
|---|---|---|
| Milestone 1: Application Foundation | Electron, React, TypeScript, Vite, dark NLE UI, window management, secure IPC, native dialogs, FFmpeg/QSV capability probe, system monitor, undo/redo command engine | **Completed** |
| Milestone 2: Media Management | Video/audio/image import, FFprobe metadata extraction, SQLite metadata cache (`sql.js`), disk thumbnail generation, versioned `.sfproj` save/load, missing asset detection & relinking | **Completed** |
| Milestone 3: Functional Timeline | Drag-and-drop from Media Library or Explorer, `+` add at playhead, linked video+audio clips, clip drag-move across compatible tracks, left/right trimming, razor/playhead split, snap, delete/ripple delete, copy/paste/duplicate, undo/redo | **Completed** |
| Milestone 4: Preview Engine | Live HTML5 layered video/image/audio timeline playback over secure `studioforge-media://` Range stream; proxy playback & FFmpeg frame rendering pending | **In Progress (Baseline Active)** |
| Milestone 5: Audio Editing | WaveSurfer.js waveforms, audio mixing, volume, fades, extraction, EQ/compressor | **Pending** |
| Milestone 6: Video Effects & Transitions | Transform, crop, color adjustments, filters, transitions, text overlays (clip scale/rotation/opacity/speed wired in Inspector; filters/transitions/text pending) | **Pending** |
| Milestone 7: Rendering & Export | FFmpeg filter graph compilation, MP4/MOV/MKV/WebM/Audio export, progress queue | **Pending** |
| Milestone 8: Advanced Editing | Keyframe interpolation, speed ramping, full proxy generation, SRT subtitles, LUTs | **Pending** |
| Milestone 9: Production Readiness | Memory profiling, crash recovery, offline QA, Windows installer packaging | **Pending** |

---

## Feature Checklist

### Completed (Milestones 1–3)
- [x] Electron + Vite + React + TypeScript + Tailwind CSS desktop app with strict sandboxing (`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`)
- [x] Custom `studioforge-media://` protocol with explicit asset allowlist and streaming byte-range support
- [x] Real FFprobe media ingestion for video, audio, and image files (`electron/services/media/mediaImportService.ts`)
- [x] Progressive background JPEG thumbnail caching (`electron/services/thumbnails/thumbnailService.ts`)
- [x] Local SQLite metadata & recent-projects persistence (`electron/database/mediaRepository.ts` via `sql.js`)
- [x] Versioned `.sfproj` save/open with missing-media detection and relink dialog (`electron/services/projects/projectService.ts`)
- [x] Windows Explorer drag-and-drop (`webUtils.getPathForFile`) and Media Library drag-to-timeline / double-click / `+` insert
- [x] Full timeline clip editing engine (`src/engine/timeline/clipOperations.ts`): move, snap, left/right trim, split (Razor & Playhead), delete, ripple delete, duplicate, copy/paste, unlink, and Undo/Redo
- [x] Baseline multi-track preview of active video, image, and audio clips in Preview Monitor
- [x] Clip timing, speed preset, opacity, scale, rotation, and audio gain controls in Inspector

### Pending (Milestones 4–9)
- [ ] Proxy media transcoding (`960x540` H.264) and FFmpeg frame-accurate fallback decoding for non-browser codecs (MKV/AVI)
- [ ] WaveSurfer.js audio waveforms, audio fade handles, EQ/compressor, and real-time audio peak meter telemetry
- [ ] Color adjustment filters, transitions, and text/subtitle overlays
- [ ] FFmpeg filter-graph export pipeline and background render queue
- [ ] Keyframe interpolation curves, speed ramping, LUTs, and crash recovery autosave
