import { app, ipcMain, type BrowserWindow } from "electron";
import { autoUpdater } from "electron-updater";
import type { UpdateState } from "../src/shared/types";

/**
 * Looks for a newer GitHub release soon after startup and downloads it in the background.
 * The page shows how far it is (src/components/UpdateCard.tsx). "Later" there is safe: the update is then
 * installed when the app is closed.
 */
export function startAutoUpdate(getWindow: () => BrowserWindow | null): void {
  if (!app.isPackaged) return;

  let state: UpdateState | null = null;
  const show = (next: UpdateState | null) => {
    state = next;
    getWindow()?.webContents.send("update:state", state);
  };

  autoUpdater.on("update-available", ({ version }) => show({ version, percent: 0, ready: false }));
  autoUpdater.on("download-progress", (progress) => {
    const percent = Math.floor(progress.percent);
    if (state && !state.ready && percent > state.percent) show({ ...state, percent });
  });
  autoUpdater.on("update-downloaded", ({ version }) => show({ version, percent: 100, ready: true }));
  autoUpdater.on("error", (error) => {
    // Offline or GitHub unreachable: the next start tries again.
    console.warn("Update failed:", error.message);
    if (state && !state.ready) show(null);
  });

  ipcMain.handle("update:install", () => {
    if (state?.ready) autoUpdater.quitAndInstall(true, true);
  });

  // The "error" event above already reports a failed check.
  autoUpdater.checkForUpdates().catch(() => undefined);
}
