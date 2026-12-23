import { app, dialog, type BrowserWindow } from "electron";
import { autoUpdater } from "electron-updater";

/**
 * Looks for a newer GitHub release soon after startup and downloads it in the background.
 * "Later" is safe: the update is then installed when the app is closed.
 */
export function startAutoUpdate(getWindow: () => BrowserWindow | null): void {
  if (!app.isPackaged) return;

  autoUpdater.on("error", (error) => {
    // Offline or GitHub unreachable: the next start tries again.
    console.warn("Update check failed:", error.message);
  });

  autoUpdater.on("update-downloaded", async ({ version }) => {
    const window = getWindow();
    if (!window) return;
    const { response } = await dialog.showMessageBox(window, {
      type: "info",
      message: `Version ${version} is ready to install.`,
      detail:
        "Restart now: the app closes, and opens again by itself in about half a minute. Or keep reading, and it will be installed when you close the app. Your books and words do not change.",
      buttons: ["Restart now", "Later"],
      defaultId: 0,
      cancelId: 1,
    });
    if (response === 0) autoUpdater.quitAndInstall(true, true);
  });

  // The "error" event above already reports a failed check.
  autoUpdater.checkForUpdates().catch(() => undefined);
}
