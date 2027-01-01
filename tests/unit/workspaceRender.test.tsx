import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '@/app/App';
import { useProjectStore } from '@/stores/useProjectStore';

describe('StudioForge dark workspace UI', () => {
  beforeEach(() => {
    useProjectStore.getState().resetProject('Milestone 2-3 Test');
  });

  it('renders Media Library, Preview Monitor, Inspector, and Multitrack Timeline', () => {
    render(<App />);

    expect(screen.getByText('StudioForge')).toBeInTheDocument();
    expect(screen.getByText('Media Library')).toBeInTheDocument();
    expect(screen.getByText('Program')).toBeInTheDocument();
    expect(screen.getByText('Sequence Settings')).toBeInTheDocument();
    expect(screen.getByTestId('monitor-timecode')).toHaveTextContent('00:00:00:00');
    expect(screen.getByText('2V / 2A')).toBeInTheDocument();
  });

  it('adds media assets to timeline, splits at playhead, and supports undo', () => {
    useProjectStore.getState().addAssets([
      {
        id: 'asset_vid',
        filePath: 'C:\\Media\\intro.mp4',
        fileName: 'intro.mp4',
        type: 'video',
        durationSeconds: 4,
        durationFrames: 120,
        width: 1280,
        height: 720,
        fps: 30,
        audioChannels: 2,
        sampleRate: 48000,
        codec: 'h264',
        fileSize: 500000,
        thumbnailPath: null,
        proxyPath: null,
        proxyStatus: 'none',
        importedAt: new Date().toISOString(),
        missing: false,
      },
      {
        id: 'asset_song',
        filePath: 'C:\\Media\\theme.mp3',
        fileName: 'theme.mp3',
        type: 'audio',
        durationSeconds: 10,
        durationFrames: 300,
        width: null,
        height: null,
        fps: null,
        audioChannels: 2,
        sampleRate: 44100,
        codec: 'mp3',
        fileSize: 400000,
        thumbnailPath: null,
        proxyPath: null,
        proxyStatus: 'none',
        importedAt: new Date().toISOString(),
        missing: false,
      },
    ]);

    render(<App />);

    // Add intro.mp4 and theme.mp3 via Media Library "+" buttons
    const addButtons = screen.getAllByTitle('Add to Timeline at Playhead');
    expect(addButtons).toHaveLength(2);
    fireEvent.click(addButtons[0]);

    expect(useProjectStore.getState().project.tracks.find((t) => t.id === 'track_v1')!.clips).toHaveLength(1);
    expect(useProjectStore.getState().project.tracks.find((t) => t.id === 'track_a1')!.clips).toHaveLength(1);

    // Move playhead to frame 60 and split
    act(() => {
      useProjectStore.getState().setPlayheadFrame(60);
    });
    fireEvent.click(screen.getByTitle('Split at Playhead (Ctrl+K)'));
    expect(useProjectStore.getState().project.tracks.find((t) => t.id === 'track_v1')!.clips).toHaveLength(2);

    // Undo split
    fireEvent.click(screen.getByTitle(/Undo Split/i));
    expect(useProjectStore.getState().project.tracks.find((t) => t.id === 'track_v1')!.clips).toHaveLength(1);
  });

  it('updates playhead timecode and supports undoable track addition', () => {
    render(<App />);

    fireEvent.click(screen.getByTitle('Next Frame (Right Arrow)'));
    expect(screen.getByTestId('monitor-timecode')).toHaveTextContent('00:00:00:01');

    fireEvent.click(screen.getByTitle('Add Video Track'));
    expect(screen.getByText('3V / 2A')).toBeInTheDocument();

    fireEvent.click(screen.getByTitle(/Undo Add video track/i));
    expect(screen.getByText('2V / 2A')).toBeInTheDocument();
  });

  it('switches inspector tabs cleanly', () => {
    render(<App />);

    fireEvent.click(screen.getByRole('tab', { name: 'Effects' }));
    expect(screen.getByText('Modular Effects Stack')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Audio' }));
    expect(screen.getByText('Clip & Track Audio Controls')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Keyframes' }));
    expect(screen.getByText('Keyframe Interpolation Engine')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Mixer' }));
    expect(screen.getByText('Master Output')).toBeInTheDocument();
  });
});
