import { useState, type DragEvent } from 'react';
import {
  AlertTriangle,
  Cpu,
  FileAudio,
  FileImage,
  FileVideo,
  FolderOpen,
  LayoutGrid,
  List,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { toMediaProtocolUrl } from '@shared/mediaUrl';
import type { MediaAsset } from '@shared/project';
import { Button } from '@/components/ui/Button';
import { useProjectStore } from '@/stores/useProjectStore';
import { useSystemStore } from '@/stores/useSystemStore';
import { useWorkspaceStore, type MediaCategoryFilter } from '@/stores/useWorkspaceStore';
import {
  generateProxyForAsset,
  importMediaFromPaths,
  promptImportFolder,
  promptImportMedia,
  promptRelinkAsset,
} from '@/utils/dialogActions';
import { getStudioForgeAPI } from '@/utils/electronBridge';
import { cn } from '@/utils/cn';

const CATEGORY_TABS: Array<{ id: MediaCategoryFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'video', label: 'Video' },
  { id: 'audio', label: 'Audio' },
  { id: 'image', label: 'Images' },
  { id: 'project', label: 'Missing' },
];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatDurationShort(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function MediaLibraryPanel() {
  const mediaCategory = useWorkspaceStore((s) => s.mediaCategory);
  const setMediaCategory = useWorkspaceStore((s) => s.setMediaCategory);
  const mediaViewMode = useWorkspaceStore((s) => s.mediaViewMode);
  const setMediaViewMode = useWorkspaceStore((s) => s.setMediaViewMode);
  const mediaSearchQuery = useWorkspaceStore((s) => s.mediaSearchQuery);
  const setMediaSearchQuery = useWorkspaceStore((s) => s.setMediaSearchQuery);
  const showNotice = useWorkspaceStore((s) => s.showNotice);

  const assets = useProjectStore((s) => s.project.assets);
  const selectedAssetId = useProjectStore((s) => s.selectedAssetId);
  const selectAsset = useProjectStore((s) => s.selectAsset);
  const removeAsset = useProjectStore((s) => s.removeAsset);
  const addAssetToTimeline = useProjectStore((s) => s.addAssetToTimeline);
  const proxyProgress = useSystemStore((s) => s.proxyProgress);

  const [isDragHover, setIsDragHover] = useState(false);

  const importCategory =
    mediaCategory === 'video' || mediaCategory === 'audio' || mediaCategory === 'image'
      ? mediaCategory
      : 'all';

  const filteredAssets = assets.filter((asset) => {
    if (mediaCategory === 'project') {
      if (!asset.missing) return false;
    } else if (mediaCategory !== 'all' && asset.type !== mediaCategory) {
      return false;
    }
    if (mediaSearchQuery.trim()) {
      return asset.fileName.toLowerCase().includes(mediaSearchQuery.trim().toLowerCase());
    }
    return true;
  });

  const selectedAsset: MediaAsset | null =
    assets.find((a) => a.id === selectedAssetId) ?? filteredAssets[0] ?? null;

  const handleAssetDragStart = (e: DragEvent<HTMLElement>, asset: MediaAsset) => {
    if (asset.missing) {
      e.preventDefault();
      return;
    }
    e.dataTransfer.setData('application/x-studioforge-asset', JSON.stringify({ assetId: asset.id }));
    e.dataTransfer.effectAllowed = 'copy';
  };

  const handleExternalDrop = async (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    setIsDragHover(false);
    if (e.dataTransfer.getData('application/x-studioforge-asset')) return;

    const api = getStudioForgeAPI();
    if (!api) return;
    const files = Array.from(e.dataTransfer.files ?? []);
    if (files.length === 0) return;

    const paths = files.map((f) => api.files.getPathForFile(f)).filter(Boolean);
    if (paths.length > 0) {
      await importMediaFromPaths(paths);
    }
  };

  const handleAddToTimeline = (asset: MediaAsset) => {
    const created = addAssetToTimeline(asset.id);
    if (!created) {
      showNotice(
        'warning',
        `No unlocked compatible track available for ${asset.fileName} (${asset.type}).`,
      );
    }
  };

  return (
    <aside
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setIsDragHover(true);
        }
      }}
      onDragLeave={() => setIsDragHover(false)}
      onDrop={(e) => void handleExternalDrop(e)}
      className={cn(
        'h-full bg-studio-panel flex flex-col min-w-0 overflow-hidden transition-colors',
        isDragHover && 'ring-2 ring-inset ring-studio-accent/70 bg-blue-950/15',
      )}
    >
      <div className="h-8 px-2.5 border-b border-studio-border flex items-center justify-between shrink-0">
        <span className="text-xs font-semibold uppercase tracking-wider text-studio-muted">
          Media Library
        </span>
        <div className="flex items-center gap-1">
          <Button
            size="xs"
            variant="primary"
            onClick={() => void promptImportMedia(importCategory)}
            title="Import Video, Audio, or Image files (Ctrl+I)"
          >
            <Plus className="w-3 h-3" />
            <span>Import</span>
          </Button>
          <Button
            size="xs"
            variant="subtle"
            onClick={() => void promptImportFolder()}
            title="Import Folder"
          >
            <FolderOpen className="w-3 h-3" />
          </Button>
        </div>
      </div>

      <div className="p-2 border-b border-studio-border space-y-2 shrink-0">
        <div className="flex items-center gap-1.5">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-studio-subtle absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={mediaSearchQuery}
              onChange={(e) => setMediaSearchQuery(e.target.value)}
              placeholder="Search media..."
              className="w-full h-7 pl-7 pr-2 rounded bg-studio-bg border border-studio-border text-xs text-studio-text placeholder:text-studio-subtle focus:outline-none focus:border-studio-accent"
            />
          </div>
          <Button
            size="icon"
            variant="ghost"
            active={mediaViewMode === 'grid'}
            onClick={() => setMediaViewMode('grid')}
            title="Thumbnail Grid View"
          >
            <LayoutGrid className="w-3.5 h-3.5" />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            active={mediaViewMode === 'list'}
            onClick={() => setMediaViewMode('list')}
            title="Details List View"
          >
            <List className="w-3.5 h-3.5" />
          </Button>
        </div>

        <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
          {CATEGORY_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMediaCategory(tab.id)}
              className={cn(
                'px-2 py-0.5 rounded text-2xs font-medium transition-colors whitespace-nowrap',
                mediaCategory === tab.id
                  ? 'bg-studio-accentMuted text-blue-300 border border-studio-accent/50'
                  : 'text-studio-muted hover:text-studio-text hover:bg-studio-hover border border-transparent',
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2">
        {filteredAssets.length === 0 ? (
          <div className="h-full min-h-[180px] border border-dashed border-studio-borderStrong rounded-md bg-studio-bg/50 p-4 flex flex-col items-center justify-center text-center gap-2">
            <div className="w-9 h-9 rounded-lg bg-studio-elevated border border-studio-border flex items-center justify-center text-studio-accent">
              <FileVideo className="w-4 h-4" />
            </div>
            <div className="space-y-1">
              <p className="text-xs font-medium text-studio-text">
                {assets.length === 0 ? 'Drop Media or Click Import' : 'No Matching Media'}
              </p>
              <p className="text-2xs text-studio-muted leading-relaxed">
                Drag videos, songs, or images from Explorer or use{' '}
                <span className="text-studio-text">Import</span>, then drag clips onto the timeline
                or double-click to insert.
              </p>
            </div>
            <div className="text-2xs text-studio-subtle space-y-0.5 pt-1">
              <div>Video: MP4, MOV, MKV, AVI, WebM, M4V</div>
              <div>Audio: MP3, WAV, AAC, FLAC, M4A, OGG</div>
              <div>Images: JPG, PNG, WebP, GIF, BMP, TIFF</div>
            </div>
          </div>
        ) : (
          <div
            className={cn(
              mediaViewMode === 'grid' ? 'grid grid-cols-2 gap-1.5' : 'flex flex-col gap-1',
            )}
          >
            {filteredAssets.map((asset) => {
              const Icon =
                asset.type === 'video'
                  ? FileVideo
                  : asset.type === 'audio'
                    ? FileAudio
                    : FileImage;
              const isSelected = selectedAsset?.id === asset.id;
              const thumbSrc = asset.thumbnailPath ? toMediaProtocolUrl(asset.thumbnailPath) : null;
              const proxyEv = proxyProgress[asset.id];
              const proxyLabel =
                asset.proxyStatus === 'ready'
                  ? 'PROXY'
                  : asset.proxyStatus === 'generating'
                    ? `${proxyEv?.progress ?? 0}%`
                    : asset.proxyStatus === 'queued'
                      ? 'QUEUE'
                      : null;

              if (mediaViewMode === 'list') {
                return (
                  <div
                    key={asset.id}
                    draggable={!asset.missing}
                    onDragStart={(e) => handleAssetDragStart(e, asset)}
                    onClick={() => selectAsset(asset.id)}
                    onDoubleClick={() => handleAddToTimeline(asset)}
                    title={`${asset.filePath}\nDrag onto timeline or double-click to insert`}
                    className={cn(
                      'rounded border p-1.5 flex items-center gap-2 cursor-grab active:cursor-grabbing group',
                      isSelected
                        ? 'border-studio-accent bg-studio-accentMuted/40'
                        : 'border-studio-border bg-studio-elevated/60 hover:border-studio-borderStrong',
                    )}
                  >
                    <div className="w-10 h-7 rounded bg-studio-bg border border-studio-border overflow-hidden flex items-center justify-center shrink-0">
                      {thumbSrc ? (
                        <img
                          src={thumbSrc}
                          alt={asset.fileName}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Icon className="w-3.5 h-3.5 text-studio-accent" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs text-studio-text truncate">{asset.fileName}</div>
                      <div className="text-2xs text-studio-subtle font-mono">
                        {formatDurationShort(asset.durationSeconds)}
                        {asset.width && asset.height ? ` · ${asset.width}×${asset.height}` : ''}
                        {proxyLabel ? ` · ${proxyLabel}` : ''}
                      </div>
                    </div>
                    {asset.missing ? (
                      <Button
                        size="xs"
                        variant="danger"
                        onClick={(e) => {
                          e.stopPropagation();
                          void promptRelinkAsset(asset.id, asset.type);
                        }}
                        title="Relink missing media"
                      >
                        <RefreshCw className="w-3 h-3" />
                      </Button>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleAddToTimeline(asset);
                        }}
                        title="Add to Timeline at Playhead"
                        className="w-6 h-6 rounded flex items-center justify-center text-studio-muted hover:text-white hover:bg-studio-accent opacity-80 group-hover:opacity-100"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        removeAsset(asset.id);
                      }}
                      title="Remove from project"
                      className="w-5 h-5 rounded flex items-center justify-center text-studio-subtle hover:text-red-400 opacity-0 group-hover:opacity-100"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                );
              }

              return (
                <div
                  key={asset.id}
                  draggable={!asset.missing}
                  onDragStart={(e) => handleAssetDragStart(e, asset)}
                  onClick={() => selectAsset(asset.id)}
                  onDoubleClick={() => handleAddToTimeline(asset)}
                  title={`${asset.filePath}\nDrag onto timeline or double-click to insert`}
                  className={cn(
                    'rounded border overflow-hidden cursor-grab active:cursor-grabbing group flex flex-col bg-studio-elevated/60',
                    isSelected
                      ? 'border-studio-accent ring-1 ring-studio-accent/50'
                      : 'border-studio-border hover:border-studio-borderStrong',
                  )}
                >
                  <div className="relative h-20 bg-[#0d0f13] flex items-center justify-center overflow-hidden">
                    {thumbSrc ? (
                      <img
                        src={thumbSrc}
                        alt={asset.fileName}
                        className="w-full h-full object-cover pointer-events-none"
                      />
                    ) : (
                      <Icon
                        className={cn(
                          'w-6 h-6',
                          asset.type === 'audio' ? 'text-emerald-400' : 'text-studio-accent',
                        )}
                      />
                    )}

                    <span className="absolute bottom-1 right-1 px-1 py-0.5 rounded bg-black/75 text-[9px] font-mono text-studio-text">
                      {formatDurationShort(asset.durationSeconds)}
                    </span>

                    <div className="absolute top-1 left-1 flex items-center gap-1">
                      <span className="px-1 py-0.5 rounded bg-black/70 text-[9px] font-mono uppercase text-studio-muted">
                        {asset.type}
                      </span>
                      {proxyLabel && (
                        <span className="px-1 py-0.5 rounded bg-blue-600/80 text-[9px] font-mono text-white">
                          {proxyLabel}
                        </span>
                      )}
                    </div>

                    {asset.missing ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void promptRelinkAsset(asset.id, asset.type);
                        }}
                        className="absolute inset-0 bg-red-950/80 flex flex-col items-center justify-center gap-1 text-red-200 text-2xs"
                      >
                        <AlertTriangle className="w-4 h-4" />
                        <span>Missing · Relink</span>
                      </button>
                    ) : (
                      <div className="absolute top-1 right-1 flex gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                        {asset.type === 'video' && asset.proxyStatus !== 'ready' && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void generateProxyForAsset(asset);
                            }}
                            title="Generate 540p Proxy for smooth editing"
                            className="w-5 h-5 rounded bg-black/80 text-studio-muted hover:text-blue-300 flex items-center justify-center"
                          >
                            <Cpu className="w-3 h-3" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleAddToTimeline(asset);
                          }}
                          title="Add to Timeline at Playhead"
                          className="w-5 h-5 rounded bg-studio-accent text-white flex items-center justify-center hover:bg-studio-accentHover shadow"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            removeAsset(asset.id);
                          }}
                          title="Remove from project"
                          className="w-5 h-5 rounded bg-black/80 text-studio-muted hover:text-red-400 flex items-center justify-center"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="px-1.5 py-1 border-t border-studio-border/60">
                    <div className="text-2xs text-studio-text truncate font-medium">
                      {asset.fileName}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="px-2.5 py-1.5 border-t border-studio-border bg-[#15171c] flex items-center justify-between gap-2 text-2xs text-studio-muted shrink-0 font-mono">
        {selectedAsset ? (
          <>
            <span className="truncate">
              {selectedAsset.width && selectedAsset.height
                ? `${selectedAsset.width}×${selectedAsset.height}`
                : selectedAsset.sampleRate
                  ? `${Math.round(selectedAsset.sampleRate / 1000)}kHz`
                  : selectedAsset.type.toUpperCase()}
              {selectedAsset.fps ? ` · ${selectedAsset.fps}fps` : ''}
            </span>
            <span className="shrink-0">{formatBytes(selectedAsset.fileSize)}</span>
          </>
        ) : (
          <>
            <span>{assets.length} Assets</span>
            <span>Non-destructive</span>
          </>
        )}
      </div>
    </aside>
  );
}
