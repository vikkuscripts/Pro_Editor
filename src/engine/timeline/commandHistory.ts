export interface HistoryCommand<TState> {
  readonly label: string;
  execute(state: TState): TState;
  undo(state: TState): TState;
}

export class CommandHistory<TState> {
  private undoStack: HistoryCommand<TState>[] = [];
  private redoStack: HistoryCommand<TState>[] = [];
  private readonly maxDepth: number;

  constructor(maxDepth = 100) {
    this.maxDepth = Math.max(1, maxDepth);
  }

  execute(command: HistoryCommand<TState>, currentState: TState): TState {
    const nextState = command.execute(currentState);
    this.undoStack.push(command);
    if (this.undoStack.length > this.maxDepth) {
      this.undoStack.shift();
    }
    this.redoStack = [];
    return nextState;
  }

  undo(currentState: TState): { state: TState; label: string | null } {
    const command = this.undoStack.pop();
    if (!command) {
      return { state: currentState, label: null };
    }
    const previousState = command.undo(currentState);
    this.redoStack.push(command);
    return { state: previousState, label: command.label };
  }

  redo(currentState: TState): { state: TState; label: string | null } {
    const command = this.redoStack.pop();
    if (!command) {
      return { state: currentState, label: null };
    }
    const nextState = command.execute(currentState);
    this.undoStack.push(command);
    return { state: nextState, label: command.label };
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  get undoLabel(): string | null {
    return this.undoStack.at(-1)?.label ?? null;
  }

  get redoLabel(): string | null {
    return this.redoStack.at(-1)?.label ?? null;
  }

  clear(): void {
    this.undoStack = [];
    this.redoStack = [];
  }
}
