import type { KokoroTTS } from "kokoro-js";
import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import {
  DEFAULT_VOICE,
  isKokoroVoiceId,
  type KokoroVoiceId,
  type TtsStatusSnapshot,
} from "../../src/shared/voices";

const MODEL_ID = "onnx-community/Kokoro-82M-v1.0-ONNX";
const MODEL_FILE = "model_quantized.onnx";
// One exact version, with its fingerprint: a file that was changed on the server or on the way is refused.
const MODEL = {
  url: `https://huggingface.co/${MODEL_ID}/resolve/1939ad2a8e416c0acfeecc08a694d14ef25f2231/onnx/${MODEL_FILE}`,
  sha256: "fbae9257e1e05ffc727e951ef9b9c98418e6d79f1c9b6b13bd59f5c9028a1478",
};
const DOWNLOAD_TIMEOUT_MS = 10 * 60 * 1000;

async function sha256(file: string): Promise<string> {
  const hash = createHash("sha256");
  await pipeline(fs.createReadStream(file), hash);
  return hash.digest("hex");
}

/**
 * Make sure the ~90 MB model is fully on disk before transformers.js sees it.
 * transformers.js writes straight to the final path and treats any existing file as a
 * finished cache hit, so an interrupted download (app closed, network lost) leaves a
 * truncated model that fails to load on every later launch. Here the file only appears
 * under its real name once its fingerprint is right.
 */
export async function ensureModelFile(file: string, model = MODEL): Promise<void> {
  if (fs.existsSync(file) && (await sha256(file)) === model.sha256) return;

  const part = `${file}.part`;
  await fs.promises.mkdir(path.dirname(file), { recursive: true });
  try {
    const res = await fetch(model.url, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
    if (!res.ok || !res.body) {
      throw new Error(`Voice model download failed (HTTP ${res.status}).`);
    }
    await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(part));
    if ((await sha256(part)) !== model.sha256) {
      throw new Error("The downloaded voice model is not the expected file.");
    }
    await fs.promises.rename(part, file);
  } catch (err) {
    await fs.promises.rm(part, { force: true });
    throw err;
  }
}

/**
 * Runs Kokoro on the Node CPU backend. Lives in the voice process (ttsWorker.ts).
 * The renderer WebGPU/WASM path is unreliable in Electron, which is why
 * voice loading showed the red "!" error in the UI.
 */
export class KokoroService {
  private tts: KokoroTTS | null = null;
  private loadPromise: Promise<KokoroTTS> | null = null;
  private status: TtsStatusSnapshot["status"] = "idle";
  private error: string | null = null;
  private voice: KokoroVoiceId = DEFAULT_VOICE;

  /** modelCacheDir: where the ~80 MB model is stored. Required when packaged (the default lives inside the read-only asar). */
  constructor(private readonly modelCacheDir?: string) {}

  getSnapshot(): TtsStatusSnapshot {
    return {
      status: this.status,
      error: this.error,
      voice: this.voice,
    };
  }

  setVoice(voice: string): TtsStatusSnapshot {
    if (isKokoroVoiceId(voice)) {
      this.voice = voice;
    }
    return this.getSnapshot();
  }

  async ensureModel(): Promise<KokoroTTS> {
    if (this.tts) return this.tts;
    if (this.loadPromise) return this.loadPromise;

    this.status = "loading";
    this.error = null;

    this.loadPromise = (async () => {
      try {
        // kokoro-js resolves the same transformers.js instance, so this env applies to its downloads.
        const { env } = await import("@huggingface/transformers");
        if (this.modelCacheDir) env.cacheDir = this.modelCacheDir;
        await ensureModelFile(
          path.join(env.cacheDir, MODEL_ID, "onnx", MODEL_FILE)
        );
        const { KokoroTTS } = await import("kokoro-js");
        const tts = await KokoroTTS.from_pretrained(MODEL_ID, {
          dtype: "q8",
          device: "cpu",
        });
        this.tts = tts;
        this.status = "ready";
        this.error = null;
        return tts;
      } catch (err) {
        this.status = "error";
        this.error =
          err instanceof Error
            ? err.message
            : "Failed to load Kokoro voice model.";
        this.loadPromise = null;
        throw err;
      }
    })();

    return this.loadPromise;
  }

  async synthesize(
    text: string,
    voice?: string
  ): Promise<{ wav: Uint8Array; voice: KokoroVoiceId }> {
    const clean = text.trim();
    if (!clean) {
      throw new Error("Nothing to speak.");
    }

    const selected =
      voice && isKokoroVoiceId(voice) ? voice : this.voice;
    this.voice = selected;

    const clipped = clean.length > 1200 ? `${clean.slice(0, 1200)}…` : clean;
    const tts = await this.ensureModel();
    const audio = await tts.generate(clipped, {
      voice: selected,
      speed: 1,
    });
    const wav = new Uint8Array(audio.toWav());
    return { wav, voice: selected };
  }
}
