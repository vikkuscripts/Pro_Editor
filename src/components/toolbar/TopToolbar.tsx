import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Copy,
  Download,
  Film,
  Minus,
  Redo2,
  Save,
  Settings,
  Square,
  Undo2,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useProjectStore } from '@/stores/useProjectStore';
import { useSystemStore } from '@/stores/useSystemStore';
import { useWorkspaceStore } from '@/stores/useWorkspaceStore';
import {
  promptCollectProjectAssets,
  promptExportSrt,
  promptImportFolder,
  promptImportMedia,
  promptImportSrt,
  promptOpenProject,
  promptSaveProject,
} from '@/utils/dialogActions';
import { getStudioForgeAPI } from '@/utils/electronBridge';

interface MenuItem {
  label: string;
  shortcut?: string;
  disabled?: boolean;
  divider?: boolean;
  action?: () => void;
}

export function TopToolbar() {
  const project = useProjectStore((s) => s.project);
  const isDirty = useProjectStore((s) => s.isDirty);
  const canUndo = useProjectStore((s) => s.canUndo);
  const canRedo = useProjectStore((s) => s.canRedo);
  const undoLabel = useProjectStore((s) => s.undoLabel);
  const redoLabel = useProjectStore((s) => s.redoLabel);
  const undo = useProjectStore((s) => s.undo);
  const redo = useProjectStore((s) => s.redo);
  const addTrack = useProjectStore((s) => s.addTrack);
  const addTextClip = useProjectStore((s) => s.addTextClip);
  const createFreezeFrameAtPlayhead = useProjectStore((s) => s.createFreezeFrameAtPlayhead);
  const joinSelectedClips = useProjectStore((s) => s.joinSelectedClips);
  const addMarker = useProjectStore((s) => s.addMarker);
  const splitAtPlayhead = useProjectStore((s) => s.splitAtPlayhead);
  const copySelectedClips = useProjectStore((s) => s.copySelectedClips);
  const pasteClipsAtPlayhead = useProjectStore((s) => s.pasteClipsAtPlayhead);
  const duplicateSelectedClips = useProjectStore((s) => s.duplicateSelectedClips);
  const deleteSelectedClips = useProjectStore((s) => s.deleteSelectedClips);
  const selectedClipIds = useProjectStore((s) => s.selectedClipIds);
  const clipboardClips = useProjectStore((s) => s.clipboardClips);
  const recentProjects = useProjectStore((s) => s.recentProjects);
  const resetProject = useProjectStore((s) => s.resetProject);
  const renameProject = useProjectStore((s) => s.renameProject);

  const openMenuId = useWorkspaceStore((s) => s.openMenuId);
  const setOpenMenuId = useWorkspaceStore((s) => s.setOpenMenuId);
  const toggleSafeAreas = useWorkspaceStore((s) => s.toggleSafeAreas);
  const toggleSnap = useWorkspaceStore((s) => s.toggleSnap);
  const setInspectorTab = useWorkspaceStore((s) => s.setInspectorTab);
  const setSettingsModalOpen = useWorkspaceStore((s) => s.setSettingsModalOpen);
  const setExportModalOpen = useWorkspaceStore((s) => s.setExportModalOpen);

  const isElectron = useSystemStore((s) => s.isElectron);
  const windowState = useSystemStore((s) => s.windowState);
  const capabilities = useSystemStore((s) => s.capabilities);
  const metrics = useSystemStore((s) => s.metrics);

  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(project.name);
  const menuContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setNameDraft(project.name);
  }, [project.name]);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(event.target as Node)
      ) {
        setOpenMenuId(null);
      }
    };
    window.addEventListener('mousedown', handleOutsideClick);
    return () => window.removeEventListener('mousedown', handleOutsideClick);
  }, [setOpenMenuId]);

  const menus: Record<string, MenuItem[]> = {
    File: [
      { label: 'New Sequence', shortcut: 'Ctrl+N', action: () => resetProject('Untitled Sequence') },
      { label: 'Open Project...', shortcut: 'Ctrl+O', action: () => void promptOpenProject() },
      { label: 'Save Project', shortcut: 'Ctrl+S', action: () => void promptSaveProject(false) },
      { label: 'Save Project As...', shortcut: 'Ctrl+Shift+S', action: () => void promptSaveProject(true) },
      { label: '', divider: true },
      { label: 'Import Media...', shortcut: 'Ctrl+I', action: () => void promptImportMedia('all') },
      { label: 'Import Folder...', action: () => void promptImportFolder() },
      { label: 'Import Subtitles (.srt)...', action: () => void promptImportSrt() },
      { label: 'Export Subtitles (.srt)...', action: () => void promptExportSrt() },
      { label: 'Collect Project Assets...', action: () => void promptCollectProjectAssets() },
      ...(recentProjects.length > 0
        ? [
            { label: '', divider: true },
            ...recentProjects.slice(0, 3).map((rp) => ({
              label: `Recent: ${rp.name}`,
              action: () => void promptOpenProject(rp.filePath),
            })),
          ]
        : []),
      { label: '', divider: true },
      { label: 'Settings & Diagnostics', action: () => setSettingsModalOpen(true) },
    ],
    Edit: [
      {
        label: undoLabel ? `Undo ${undoLabel}` : 'Undo',
        shortcut: 'Ctrl+Z',
        disabled: !canUndo,
        action: () => undo(),
      },
      {
        label: redoLabel ? `Redo ${redoLabel}` : 'Redo',
        shortcut: 'Ctrl+Y',
        disabled: !canRedo,
        action: () => redo(),
      },
      { label: '', divider: true },
      {
        label: 'Copy Clips',
        shortcut: 'Ctrl+C',
        disabled: selectedClipIds.length === 0,
        action: () => copySelectedClips(),
      },
      {
        label: 'Paste Clips at Playhead',
        shortcut: 'Ctrl+V',
        disabled: clipboardClips.length === 0,
        action: () => pasteClipsAtPlayhead(),
      },
      {
        label: 'Duplicate Selected',
        shortcut: 'Ctrl+D',
        disabled: selectedClipIds.length === 0,
        action: () => duplicateSelectedClips(),
      },
      {
        label: 'Delete Selected',
        shortcut: 'Del',
        disabled: selectedClipIds.length === 0,
        action: () => deleteSelectedClips(false),
      },
      {
        label: 'Ripple Delete Selected',
        shortcut: 'Shift+Del',
        disabled: selectedClipIds.length === 0,
        action: () => deleteSelectedClips(true),
      },
    ],
    View: [
      { label: 'Toggle Safe-Area Guides', action: () => toggleSafeAreas() },
      {
        label: windowState.isFullScreen ? 'Exit Fullscreen' : 'Enter Fullscreen',
        shortcut: 'F11',
        disabled: !isElectron,
        action: () => {
          const api = getStudioForgeAPI();
          if (api) void api.window.setFullScreen(!windowState.isFullScreen);
        },
      },
      { label: 'Hardware & System Diagnostics', action: () => setSettingsModalOpen(true) },
    ],
    Timeline: [
      { label: 'Split at Playhead', shortcut: 'Ctrl+K', action: () => splitAtPlayhead() },
      { label: 'Add Plain Title', action: () => addTextClip('plain', 'StudioForge Title') },
      { label: 'Add Lower Third', action: () => addTextClip('lower-third', 'Speaker Name') },
      { label: 'Create Freeze Frame', action: () => createFreezeFrameAtPlayhead() },
      { label: 'Join Selected Clips', action: () => joinSelectedClips() },
      { label: '', divider: true },
      { label: 'Add Video Track', action: () => addTrack('video') },
      { label: 'Add Audio Track', action: () => addTrack('audio') },
      { label: 'Add Text Track', action: () => addTrack('text') },
      { label: 'Add Marker at Playhead', shortcut: 'M', action: () => addMarker() },
      { label: 'Toggle Snapping', shortcut: 'S', action: () => toggleSnap() },
    ],
    Effects: [
      { label: 'Open Effects Inspector', action: () => setInspectorTab('effects') },
      { label: 'Open Audio Inspector', action: () => setInspectorTab('audio') },
      { label: 'Open Audio Mixer', action: () => setInspectorTab('mixer') },
      { label: 'Open Keyframes Inspector', action: () => setInspectorTab('keyframes') },
    ],
    Export: [
      { label: 'Export Video / Audio...', shortcut: 'Ctrl+E', action: () => setExportModalOpen(true) },
    ],
  };

  const commitName = () => {
    setEditingName(false);
    renameProject(nameDraft);
  };

  const memText = metrics ? `${metrics.processRssMb} MB` : '---';
  const pressureTone =
    metrics?.memoryPressure === 'high'
      ? 'text-red-400 border-red-700/60 bg-red-950/50'
      : metrics?.memoryPressure === 'elevated'
        ? 'text-amber-300 border-amber-700/60 bg-amber-950/40'
        : 'text-studio-muted border-studio-border bg-studio-elevated';

  return (
    <header className="h-10 shrink-0 bg-[#15171c] border-b border-studio-border px-2.5 flex items-center justify-between gap-2 app-drag-region z-30">
      <div className="flex items-center gap-2 min-w-0 app-no-drag" ref={menuContainerRef}>
        <div className="flex items-center gap-1.5 pr-1">
          <div className="w-6 h-6 rounded bg-studio-accent/20 border border-studio-accent/50 flex items-center justify-center text-studio-accent">
            <Film className="w-3.5 h-3.5" />
          </div>
          <span className="text-xs font-semibold tracking-tight text-studio-text hidden sm:inline">
            StudioForge
          </span>
        </div>

        <nav className="flex items-center gap-0.5" aria-label="Application Menus">
          {Object.keys(menus).map((menuName) => (
            <div key={menuName} className="relative">
              <button
                type="button"
                onClick={() => setOpenMenuId(openMenuId === menuName ? null : menuName)}
                className={`px-2 py-1 text-xs rounded transition-colors ${
                  openMenuId === menuName
                    ? 'bg-studio-hover text-studio-text'
                    : 'text-studio-muted hover:text-studio-text hover:bg-studio-hover/60'
                }`}
              >
                {menuName}
              </button>
              {openMenuId === menuName && (
                <div className="absolute left-0 top-full mt-1 w-56 bg-studio-elevated border border-studio-borderStrong rounded-md shadow-xl py-1 z-50">
                  {menus[menuName].map((item, idx) =>
                    item.divider ? (
                      <div key={`div-${idx}`} className="my-1 border-t border-studio-border" />
                    ) : (
                      <button
                        key={item.label}
                        type="button"
                        disabled={item.disabled}
                        onClick={() => {
                          setOpenMenuId(null);
                          item.action?.();
                        }}
                        className="w-full px-3 py-1.5 text-left text-xs text-studio-text hover:bg-studio-accent hover:text-white disabled:opacity-40 disabled:pointer-events-none flex items-center justify-between gap-2"
                      >
                        <span>{item.label}</span>
                        {item.shortcut && (
                          <span className="text-2xs opacity-70 font-mono">{item.shortcut}</span>
                        )}
                      </button>
                    ),
                  )}
                </div>
              )}
            </div>
          ))}
        </nav>

        <div className="h-4 w-px bg-studio-border mx-1 hidden md:block" />

        <div className="hidden md:flex items-center gap-1.5 min-w-0">
          {editingName ? (
            <input
              autoFocus
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              onBlur={commitName}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitName();
                if (e.key === 'Escape') {
                  setNameDraft(project.name);
                  setEditingName(false);
                }
              }}
              className="h-6 px-2 text-xs bg-studio-bg border border-studio-accent rounded text-studio-text focus:outline-none w-44"
            />
          ) : (
            <button
              type="button"
              onClick={() => setEditingName(true)}
              title="Click to rename project"
              className="text-xs font-medium text-studio-text hover:text-blue-300 truncate max-w-[180px] px-1.5 py-0.5 rounded hover:bg-studio-hover"
            >
              {project.name}
              {isDirty && <span className="text-studio-accent ml-1">*</span>}
            </button>
          )}
          <span className="text-2xs px-1.5 py-0.5 rounded bg-studio-elevated border border-studio-border text-studio-muted font-mono">
            {project.settings.height}p · {project.settings.fps}fps
          </span>
        </div>
      </div>

      <div className="flex items-center gap-1.5 app-no-drag">
        <Button
          size="icon"
          variant="ghost"
          disabled={!canUndo}
          onClick={() => undo()}
          title={undoLabel ? `Undo ${undoLabel} (Ctrl+Z)` : 'Nothing to undo'}
        >
          <Undo2 className="w-3.5 h-3.5" />
        </Button>
        <Button
          size="icon"
          variant="ghost"
          disabled={!canRedo}
          onClick={() => redo()}
          title={redoLabel ? `Redo ${redoLabel} (Ctrl+Y)` : 'Nothing to redo'}
        >
          <Redo2 className="w-3.5 h-3.5" />
        </Button>
        <Button
          size="sm"
          variant="subtle"
          onClick={() => void promptSaveProject(false)}
          title="Save Project (Ctrl+S)"
        >
          <Save className="w-3.5 h-3.5" />
          <span className="hidden lg:inline">Save</span>
        </Button>

        <button
          type="button"
          onClick={() => setSettingsModalOpen(true)}
          title="System Resources & FFmpeg Hardware Diagnostics"
          className={`h-7 px-2 rounded border text-2xs font-mono flex items-center gap-1.5 transition-colors hover:border-studio-borderStrong ${pressureTone}`}
        >
          <Activity className="w-3 h-3 text-studio-accent" />
          <span className="hidden xl:inline">RAM {memText}</span>
          <span className="hidden lg:inline text-studio-subtle">|</span>
          <span>
            {capabilities?.ffmpegAvailable
              ? capabilities.qsvEncoderUsable
                ? 'QSV Ready'
                : 'FFmpeg CPU'
              : isElectron
                ? 'FFmpeg Check'
                : 'Web Shell'}
          </span>
        </button>

        <Button
          size="icon"
          variant="ghost"
          onClick={() => setSettingsModalOpen(true)}
          title="Settings & Diagnostics"
        >
          <Settings className="w-3.5 h-3.5" />
        </Button>

        <Button size="sm" variant="primary" onClick={() => setExportModalOpen(true)}>
          <Download className="w-3.5 h-3.5" />
          <span>Export</span>
        </Button>

        {isElectron && (
          <div className="flex items-center ml-1 pl-1.5 border-l border-studio-border gap-0.5">
            <button
              type="button"
              aria-label="Minimize window"
              onClick={() => void getStudioForgeAPI()?.window.minimize()}
              className="w-7 h-7 flex items-center justify-center rounded text-studio-muted hover:text-studio-text hover:bg-studio-hover"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-label={windowState.isMaximized ? 'Restore window' : 'Maximize window'}
              onClick={() => void getStudioForgeAPI()?.window.toggleMaximize()}
              className="w-7 h-7 flex items-center justify-center rounded text-studio-muted hover:text-studio-text hover:bg-studio-hover"
            >
              {windowState.isMaximized ? (
                <Copy className="w-3 h-3" />
              ) : (
                <Square className="w-3 h-3" />
              )}
            </button>
            <button
              type="button"
              aria-label="Close window"
              onClick={() => void getStudioForgeAPI()?.window.close()}
              className="w-7 h-7 flex items-center justify-center rounded text-studio-muted hover:text-white hover:bg-red-600/80"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
