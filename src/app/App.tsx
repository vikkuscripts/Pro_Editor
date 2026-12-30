import { useEffect } from 'react';
import { X } from 'lucide-react';
import { InspectorPanel } from '@/components/inspector/InspectorPanel';
import { MediaLibraryPanel } from '@/components/media-library/MediaLibraryPanel';
import { SettingsModal } from '@/components/modals/SettingsModal';
import { PreviewMonitorPanel } from '@/components/preview/PreviewMonitorPanel';
import { TimelinePanel } from '@/components/timeline/TimelinePanel';
import { TopToolbar } from '@/components/toolbar/TopToolbar';
import { SplitResizer } from '@/components/ui/SplitResizer';
import { useSystemHealth } from '@/hooks/useSystemHealth';
import { useProjectStore } from '@/stores/useProjectStore';
import { useSystemStore } from '@/stores/useSystemStore';
import { useWorkspaceStore } from '@/stores/useWorkspaceStore';
import {
  promptImportMedia,
  promptOpenProject,
  promptSaveProject,
} from '@/utils/dialogActions';
import { getStudioForgeAPI } from '@/utils/electronBridge';

export function App() {
  useSystemHealth();

  const leftPanelWidth = useWorkspaceStore((s) => s.leftPanelWidth);
  const rightPanelWidth = useWorkspaceStore((s) => s.rightPanelWidth);
  const bottomPanelHeight = useWorkspaceStore((s) => s.bottomPanelHeight);
  const setLeftPanelWidth = useWorkspaceStore((s) => s.setLeftPanelWidth);
  const setRightPanelWidth = useWorkspaceStore((s) => s.setRightPanelWidth);
  const setBottomPanelHeight = useWorkspaceStore((s) => s.setBottomPanelHeight);
  const notice = useWorkspaceStore((s) => s.notice);
  const dismissNotice = useWorkspaceStore((s) => s.dismissNotice);
  const setActiveTool = useWorkspaceStore((s) => s.setActiveTool);
  const toggleSnap = useWorkspaceStore((s) => s.toggleSnap);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => dismissNotice(), 6000);
    return () => window.clearTimeout(timer);
  }, [notice, dismissNotice]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable;
      if (isEditable) return;

      const projectStore = useProjectStore.getState();

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          projectStore.redo();
        } else {
          projectStore.undo();
        }
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        projectStore.redo();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        projectStore.resetProject('Untitled Sequence');
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void promptSaveProject(e.shiftKey);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        void promptOpenProject();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'i') {
        e.preventDefault();
        void promptImportMedia('all');
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        projectStore.splitAtPlayhead();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        projectStore.copySelectedClips();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') {
        e.preventDefault();
        projectStore.pasteClipsAtPlayhead();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        projectStore.duplicateSelectedClips();
        return;
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (projectStore.selectedClipIds.length > 0) {
          e.preventDefault();
          projectStore.deleteSelectedClips(e.shiftKey);
        }
        return;
      }

      if (e.key === ' ') {
        e.preventDefault();
        projectStore.setPlaying(!projectStore.isPlaying);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        projectStore.stepFrames(-1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        projectStore.stepFrames(1);
      } else if (e.key === 'Home') {
        e.preventDefault();
        projectStore.goToStart();
      } else if (e.key === 'End') {
        e.preventDefault();
        projectStore.goToEnd();
      } else if (e.key.toLowerCase() === 'v' && !e.ctrlKey && !e.metaKey) {
        setActiveTool('select');
      } else if (e.key.toLowerCase() === 'c' && !e.ctrlKey && !e.metaKey) {
        setActiveTool('razor');
      } else if (e.key.toLowerCase() === 's' && !e.ctrlKey && !e.metaKey) {
        toggleSnap();
      } else if (e.key.toLowerCase() === 'm' && !e.ctrlKey && !e.metaKey) {
        projectStore.addMarker();
      } else if (e.key === 'F11') {
        e.preventDefault();
        const api = getStudioForgeAPI();
        const isFull = useSystemStore.getState().windowState.isFullScreen;
        if (api) void api.window.setFullScreen(!isFull);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [setActiveTool, toggleSnap]);

  return (
    <div className="h-screen w-screen bg-studio-bg text-studio-text flex flex-col overflow-hidden">
      <TopToolbar />

      {notice && (
        <div
          role="status"
          className={`px-3 py-1.5 text-xs border-b border-studio-border flex items-center justify-between gap-2 shrink-0 ${
            notice.tone === 'error'
              ? 'bg-red-950/70 text-red-200'
              : notice.tone === 'warning'
                ? 'bg-amber-950/70 text-amber-200'
                : 'bg-blue-950/50 text-blue-200'
          }`}
        >
          <span className="truncate">{notice.message}</span>
          <button
            type="button"
            onClick={dismissNotice}
            aria-label="Dismiss notification"
            className="p-0.5 rounded hover:bg-white/10"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Upper 3-column NLE Workspace */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <div style={{ width: leftPanelWidth }} className="shrink-0 h-full min-w-0">
          <MediaLibraryPanel />
        </div>

        <SplitResizer
          orientation="vertical"
          onDelta={(dx) => setLeftPanelWidth(useWorkspaceStore.getState().leftPanelWidth + dx)}
        />

        <div className="flex-1 h-full min-w-[260px]">
          <PreviewMonitorPanel />
        </div>

        <SplitResizer
          orientation="vertical"
          onDelta={(dx) => setRightPanelWidth(useWorkspaceStore.getState().rightPanelWidth - dx)}
        />

        <div style={{ width: rightPanelWidth }} className="shrink-0 h-full min-w-0">
          <InspectorPanel />
        </div>
      </div>

      <SplitResizer
        orientation="horizontal"
        onDelta={(dy) =>
          setBottomPanelHeight(useWorkspaceStore.getState().bottomPanelHeight - dy)
        }
      />

      {/* Bottom Multitrack Timeline */}
      <div style={{ height: bottomPanelHeight }} className="shrink-0 min-h-0">
        <TimelinePanel />
      </div>

      <SettingsModal />
    </div>
  );
}
