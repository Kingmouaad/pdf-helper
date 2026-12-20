import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";
import { TtsClient } from "../electron/tts/ttsClient";

const children = vi.hoisted(() => [] as any[]);

vi.mock("electron", () => ({
  utilityProcess: {
    fork: () => {
      const child = Object.assign(new EventEmitter(), { postMessage: vi.fn() });
      children.push(child);
      return child;
    },
  },
}));

describe("TtsClient", () => {
  it("fails waiting requests if the voice process dies, then starts a new one", async () => {
    const client = new TtsClient();
    const waiting = client.synthesize("hello");
    children[0].emit("exit", 1);
    await expect(waiting).rejects.toThrow("stopped unexpectedly");

    const next = client.synthesize("again");
    children[1].emit("message", { id: 2, result: "audio" });
    await expect(next).resolves.toBe("audio");
  });
});
