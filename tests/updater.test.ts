import { EventEmitter } from "node:events";
import { expect, it, vi } from "vitest";

const { handlers } = vi.hoisted(() => ({ handlers: new Map<string, () => void>() }));
vi.mock("electron", () => ({
  app: { isPackaged: true },
  ipcMain: { handle: (name: string, run: () => void) => handlers.set(name, run) },
}));
vi.mock("electron-updater", async () => {
  const { EventEmitter } = await import("node:events");
  return {
    autoUpdater: Object.assign(new EventEmitter(), {
      checkForUpdates: () => Promise.resolve(null),
      quitAndInstall: vi.fn(),
    }),
  };
});

import { autoUpdater } from "electron-updater";
import { startAutoUpdate } from "../electron/updater";

it("tells the page about each step of an update, and restarts only when it is ready", () => {
  const sent: unknown[] = [];
  const window = { webContents: { send: (_channel: string, state: unknown) => sent.push(state) } };
  startAutoUpdate(() => window as never);
  const updater = autoUpdater as unknown as EventEmitter;
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  const last = () => sent.at(-1);

  updater.emit("error", new Error("offline"));
  expect(sent).toEqual([]);

  updater.emit("update-available", { version: "2.0.0" });
  updater.emit("download-progress", { percent: 41.2 });
  updater.emit("download-progress", { percent: 41.9 });
  expect(sent).toHaveLength(2);
  expect(last()).toEqual({ version: "2.0.0", percent: 41, ready: false });
  handlers.get("update:install")!();
  expect(autoUpdater.quitAndInstall).not.toHaveBeenCalled();

  updater.emit("error", new Error("connection lost"));
  expect(last()).toBeNull();

  updater.emit("update-downloaded", { version: "2.0.0" });
  updater.emit("error", new Error("too late to matter"));
  expect(last()).toEqual({ version: "2.0.0", percent: 100, ready: true });
  handlers.get("update:install")!();
  expect(autoUpdater.quitAndInstall).toHaveBeenCalledWith(true, true);
});
