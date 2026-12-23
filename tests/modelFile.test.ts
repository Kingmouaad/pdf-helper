import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ensureModelFile } from "../electron/tts/kokoroService";

const FULL = Buffer.from("0123456789".repeat(100)); // 1000 bytes: the "real" model
const MODEL = { url: "https://example.test/model.onnx", sha256: createHash("sha256").update(FULL).digest("hex") };

/** Fake network: streams `body`, optionally dying part-way. */
function fakeNetwork(opts: { failAfter?: number; body?: Buffer } = {}) {
  const body = opts.body ?? FULL;
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      const stream = new ReadableStream({
        start(controller) {
          const cut = opts.failAfter ?? body.length;
          controller.enqueue(body.subarray(0, cut));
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
    await ensureModelFile(file, MODEL);
    expect(fs.readFileSync(file).equals(FULL)).toBe(true);
    expect(fs.existsSync(`${file}.part`)).toBe(false);
  });

  it("replaces a truncated model left by an interrupted earlier download", async () => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, FULL.subarray(0, 100)); // what transformers.js used to leave behind
    fakeNetwork();
    await ensureModelFile(file, MODEL);
    expect(fs.statSync(file).size).toBe(FULL.length);
  });

  it("an interrupted download never appears under the real name", async () => {
    fakeNetwork({ failAfter: 300 });
    await expect(ensureModelFile(file, MODEL)).rejects.toThrow("connection lost");
    expect(fs.existsSync(file)).toBe(false);
    expect(fs.existsSync(`${file}.part`)).toBe(false);
  });

  it("keeps a complete model without downloading it again", async () => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, FULL);
    fakeNetwork();
    await ensureModelFile(file, MODEL);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("refuses a file that is not the model we chose, even with the right size", async () => {
    fakeNetwork({ body: Buffer.alloc(FULL.length, "x") });
    await expect(ensureModelFile(file, MODEL)).rejects.toThrow("not the expected file");
    expect(fs.existsSync(file)).toBe(false);
    expect(fs.existsSync(`${file}.part`)).toBe(false);
  });
});
