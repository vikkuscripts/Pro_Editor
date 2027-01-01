import { create } from 'zustand';

export type MediaCategoryFilter = 'all' | 'video' | 'audio' | 'image' | 'project';
export type MediaViewMode = 'grid' | 'list';
export type InspectorTab = 'properties' | 'effects' | 'audio' | 'keyframes' | 'mixer';
export type TimelineTool = 'select' | 'razor';
export type PreviewZoomMode = 'fit' | '0.5' | '1' | '2';

export interface StatusNotice {
  id: number;
  tone: 'info' | 'success' | 'warning' | 'error';
  message: string;
}

interface WorkspaceState {
  leftPanelWidth: number;
  rightPanelWidth: number;
  bottomPanelHeight: number;
  mediaCategory: MediaCategoryFilter;
  mediaViewMode: MediaViewMode;
  mediaSearchQuery: string;
  inspectorTab: InspectorTab;
  activeTool: TimelineTool;
  snapEnabled: boolean;
  showSafeAreas: boolean;
  previewZoom: PreviewZoomMode;
  timelinePixelsPerFrame: number;
  settingsModalOpen: boolean;
  exportModalOpen: boolean;
  openMenuId: string | null;
  notice: StatusNotice | null;

  setLeftPanelWidth: (width: number) => void;
  setRightPanelWidth: (width: number) => void;
  setBottomPanelHeight: (height: number) => void;
  setMediaCategory: (cat: MediaCategoryFilter) => void;
  setMediaViewMode: (mode: MediaViewMode) => void;
  setMediaSearchQuery: (query: string) => void;
  setInspectorTab: (tab: InspectorTab) => void;
  setActiveTool: (tool: TimelineTool) => void;
  toggleSnap: () => void;
  toggleSafeAreas: () => void;
  setPreviewZoom: (zoom: PreviewZoomMode) => void;
  setTimelinePixelsPerFrame: (ppf: number) => void;
  zoomTimelineBy: (factor: number) => void;
  setSettingsModalOpen: (open: boolean) => void;
  setExportModalOpen: (open: boolean) => void;
  setOpenMenuId: (menuId: string | null) => void;
  showNotice: (tone: StatusNotice['tone'], message: string) => void;
  dismissNotice: () => void;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export const useWorkspaceStore = create<WorkspaceState>((set, get) => ({
  leftPanelWidth: 290,
  rightPanelWidth: 330,
  bottomPanelHeight: 275,
  mediaCategory: 'all',
  mediaViewMode: 'grid',
  mediaSearchQuery: '',
  inspectorTab: 'properties',
  activeTool: 'select',
  snapEnabled: true,
  showSafeAreas: false,
  previewZoom: 'fit',
  timelinePixelsPerFrame: 2.2,
  settingsModalOpen: false,
  exportModalOpen: false,
  openMenuId: null,
  notice: null,

  setLeftPanelWidth: (width) => set({ leftPanelWidth: clamp(width, 220, 480) }),
  setRightPanelWidth: (width) => set({ rightPanelWidth: clamp(width, 250, 520) }),
  setBottomPanelHeight: (height) => set({ bottomPanelHeight: clamp(height, 190, 520) }),
  setMediaCategory: (mediaCategory) => set({ mediaCategory }),
  setMediaViewMode: (mediaViewMode) => set({ mediaViewMode }),
  setMediaSearchQuery: (mediaSearchQuery) => set({ mediaSearchQuery }),
  setInspectorTab: (inspectorTab) => set({ inspectorTab }),
  setActiveTool: (activeTool) => set({ activeTool }),
  toggleSnap: () => set({ snapEnabled: !get().snapEnabled }),
  toggleSafeAreas: () => set({ showSafeAreas: !get().showSafeAreas }),
  setPreviewZoom: (previewZoom) => set({ previewZoom }),
  setTimelinePixelsPerFrame: (ppf) =>
    set({ timelinePixelsPerFrame: clamp(Number(ppf.toFixed(3)), 0.15, 16) }),
  zoomTimelineBy: (factor) => {
    const next = get().timelinePixelsPerFrame * factor;
    set({ timelinePixelsPerFrame: clamp(Number(next.toFixed(3)), 0.15, 16) });
  },
  setSettingsModalOpen: (settingsModalOpen) => set({ settingsModalOpen }),
  setExportModalOpen: (exportModalOpen) => set({ exportModalOpen }),
  setOpenMenuId: (openMenuId) => set({ openMenuId }),
  showNotice: (tone, message) => set({ notice: { id: Date.now(), tone, message } }),
  dismissNotice: () => set({ notice: null }),
}));
