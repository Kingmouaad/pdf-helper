import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ensureModelFile } from "../electron/tts/kokoroService";

const FULL = Buffer.from("0123456789".repeat(100)); // 1000 bytes: the "real" model

/** Fake network: HEAD reports FULL's length; GET streams `body`, optionally dying part-way. */
function fakeNetwork(opts: { failAfter?: number } = {}) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: { method?: string }) => {
      if (init?.method === "HEAD") {
        return new Response(null, {
          headers: { "content-length": String(FULL.length) },
        });
      }
      const stream = new ReadableStream({
        start(controller) {
          const cut = opts.failAfter ?? FULL.length;
          controller.enqueue(FULL.subarray(0, cut));
          if (opts.failAfter !== undefined) {
            controller.error(new Error("connection lost"));
          } else {
            controller.close();
          }
        },
      });
      return new Response(stream);
    })
  );
}

describe("ensureModelFile", () => {
  let dir: string;
  let file: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "model-"));
    file = path.join(dir, "onnx", "model.onnx");
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("downloads a missing model and leaves no .part file", async () => {
    fakeNetwork();
    await ensureModelFile(file);
    expect(fs.readFileSync(file).equals(FULL)).toBe(true);
    expect(fs.existsSync(`${file}.part`)).toBe(false);
  });

  it("replaces a truncated model left by an interrupted earlier download", async () => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, FULL.subarray(0, 100)); // what transformers.js used to leave behind
    fakeNetwork();
    await ensureModelFile(file);
    expect(fs.statSync(file).size).toBe(FULL.length);
  });

  it("an interrupted download never appears under the real name", async () => {
    fakeNetwork({ failAfter: 300 });
    await expect(ensureModelFile(file)).rejects.toThrow("connection lost");
    expect(fs.existsSync(file)).toBe(false);
    expect(fs.existsSync(`${file}.part`)).toBe(false);
  });

  it("keeps a complete model without downloading it again", async () => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, FULL);
    fakeNetwork();
    await ensureModelFile(file);
    const calls = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls;
    expect(calls.every(([, init]) => init?.method === "HEAD")).toBe(true);
  });
});
