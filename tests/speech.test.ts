import { afterEach, describe, expect, it, vi } from "vitest";
import { synthesizeWithKokoro } from "../src/audio/kokoroTts";
import { speakSentences, splitSentences } from "../src/audio/pronunciation";

const events: string[] = [];
const synthesizeSpeech = vi.fn(async (text: string, voice: string) => {
  events.push(`make ${text}`);
  return { wav: new Uint8Array(4), voice };
});

function fakeApp() {
  events.length = 0;
  synthesizeSpeech.mockClear();
  vi.stubGlobal("window", { pdfReaderAPI: { synthesizeSpeech } });
  vi.stubGlobal(
    "Audio",
    class {
      onended?: () => void;
      async play() {
        events.push("play");
        queueMicrotask(() => this.onended?.());
      }
      pause() {}
    }
  );
}

describe("voice playback", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("prepares the whole answer before playing, and replays it from the cache", async () => {
    fakeApp();
    await speakSentences("One. Two.");
    expect(events).toEqual(["make One.", "make Two.", "play", "play"]);

    events.length = 0;
    await speakSentences("One. Two.");
    expect(events).toEqual(["play", "play"]);
  });

  it("does not cache a failure", async () => {
    fakeApp();
    synthesizeSpeech.mockRejectedValueOnce(new Error("boom"));
    await expect(synthesizeWithKokoro("Three.")).rejects.toThrow("boom");
    await synthesizeWithKokoro("Three.");
    expect(synthesizeSpeech).toHaveBeenCalledTimes(2);
  });
});

describe("splitSentences", () => {
  it("splits by sentence and line", () => {
    expect(splitSentences("It waits. Then it retries!\nFirst item\nSecond item")).toEqual([
      "It waits.",
      "Then it retries!",
      "First item",
      "Second item",
    ]);
  });

  it("never sends Arabic to the English voice", () => {
    expect(splitSentences("Jitter helps (التذبذب).\nينتظر العميل مدة أطول.")).toEqual([
      "Jitter helps ( ).",
    ]);
    expect(splitSentences("   ")).toEqual([]);
  });

  it("cuts long sentences without losing words", () => {
    const long = `${"retry ".repeat(40).trim()}.`;
    const chunks = splitSentences(long, 50);
    expect(chunks.every((c) => c.length <= 50)).toBe(true);
    expect(chunks.join(" ")).toBe(long);
  });
});
