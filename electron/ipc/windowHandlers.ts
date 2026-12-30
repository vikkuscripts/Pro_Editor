import { BrowserWindow, ipcMain } from 'electron';
import { IPC_CHANNELS, type WindowState } from '@shared/ipc';
import { assertTrustedSender, validateBooleanFlag } from './validators';

export function buildWindowState(win: BrowserWindow | null): WindowState {
  if (!win || win.isDestroyed()) {
    return { isMaximized: false, isFullScreen: false, isFocused: false };
  }
  return {
    isMaximized: win.isMaximized(),
    isFullScreen: win.isFullScreen(),
    isFocused: win.isFocused(),
  };
}

export function registerWindowHandlers(
  getWindow: () => BrowserWindow | null,
  devServerUrl?: string,
): void {
  ipcMain.handle(IPC_CHANNELS.WINDOW_MINIMIZE, (event) => {
    assertTrustedSender(event, devServerUrl);
    const win = getWindow();
    if (win && !win.isDestroyed()) {
      win.minimize();
    }
  });

  ipcMain.handle(IPC_CHANNELS.WINDOW_MAXIMIZE_TOGGLE, (event) => {
    assertTrustedSender(event, devServerUrl);
    const win = getWindow();
    if (!win || win.isDestroyed()) return buildWindowState(null);
    if (win.isMaximized()) {
      win.unmaximize();
    } else {
      win.maximize();
    }
    return buildWindowState(win);
  });

  ipcMain.handle(IPC_CHANNELS.WINDOW_CLOSE, (event) => {
    assertTrustedSender(event, devServerUrl);
    const win = getWindow();
    if (win && !win.isDestroyed()) {
      win.close();
    }
  });

  ipcMain.handle(IPC_CHANNELS.WINDOW_GET_STATE, (event) => {
    assertTrustedSender(event, devServerUrl);
    return buildWindowState(getWindow());
  });

  ipcMain.handle(IPC_CHANNELS.WINDOW_SET_FULLSCREEN, (event, rawFlag: unknown) => {
    assertTrustedSender(event, devServerUrl);
    const flag = validateBooleanFlag(rawFlag, 'fullscreen');
    const win = getWindow();
    if (win && !win.isDestroyed()) {
      win.setFullScreen(flag);
    }
    return buildWindowState(win);
  });
}
