import { describe, expect, it } from 'vitest';
import { CommandHistory } from '@/engine/timeline/commandHistory';
import { useProjectStore } from '@/stores/useProjectStore';

describe('CommandHistory', () => {
  it('executes, undoes, redoes, and truncates redo stack on new command', () => {
    const history = new CommandHistory<number>(10);
    let state = 0;

    state = history.execute(
      {
        label: 'Add 5',
        execute: (s) => s + 5,
        undo: (s) => s - 5,
      },
      state,
    );
    expect(state).toBe(5);
    expect(history.canUndo).toBe(true);
    expect(history.canRedo).toBe(false);

    state = history.execute(
      {
        label: 'Add 3',
        execute: (s) => s + 3,
        undo: (s) => s - 3,
      },
      state,
    );
    expect(state).toBe(8);

    const undone = history.undo(state);
    state = undone.state;
    expect(state).toBe(5);
    expect(undone.label).toBe('Add 3');
    expect(history.canRedo).toBe(true);

    const redone = history.redo(state);
    state = redone.state;
    expect(state).toBe(8);

    state = history.undo(state).state;
    state = history.execute(
      {
        label: 'Add 10',
        execute: (s) => s + 10,
        undo: (s) => s - 10,
      },
      state,
    );
    expect(state).toBe(15);
    expect(history.canRedo).toBe(false);
  });
});

describe('useProjectStore track & marker undo/redo', () => {
  it('supports adding/removing tracks and markers with undo/redo', () => {
    const store = useProjectStore.getState();
    store.resetProject('Test Project');
    expect(useProjectStore.getState().project.tracks).toHaveLength(4);

    store.addTrack('video');
    expect(useProjectStore.getState().project.tracks).toHaveLength(5);
    expect(useProjectStore.getState().canUndo).toBe(true);

    store.undo();
    expect(useProjectStore.getState().project.tracks).toHaveLength(4);
    expect(useProjectStore.getState().canRedo).toBe(true);

    store.redo();
    expect(useProjectStore.getState().project.tracks).toHaveLength(5);

    store.setPlayheadFrame(45);
    store.addMarker();
    expect(useProjectStore.getState().project.markers).toHaveLength(1);
    expect(useProjectStore.getState().project.markers[0].frame).toBe(45);

    store.undo();
    expect(useProjectStore.getState().project.markers).toHaveLength(0);
  });
});
