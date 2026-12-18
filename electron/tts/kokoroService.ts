import type { KokoroTTS } from "kokoro-js";
import {
  DEFAULT_VOICE,
  isKokoroVoiceId,
  type KokoroVoiceId,
  type TtsStatusSnapshot,
} from "../../src/shared/voices";

const MODEL_ID = "onnx-community/Kokoro-82M-v1.0-ONNX";

/**
 * Runs Kokoro in the Electron main process (Node CPU backend).
 * The renderer WebGPU/WASM path is unreliable in Electron, which is why
 * voice loading showed the red "!" error in the UI.
 */
export class KokoroService {
  private tts: KokoroTTS | null = null;
  private loadPromise: Promise<KokoroTTS> | null = null;
  private status: TtsStatusSnapshot["status"] = "idle";
  private error: string | null = null;
  private voice: KokoroVoiceId = DEFAULT_VOICE;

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

  prefetch(): void {
    void this.ensureModel().catch(() => {
      // error stored on snapshot
    });
  }

  async ensureModel(): Promise<KokoroTTS> {
    if (this.tts) return this.tts;
    if (this.loadPromise) return this.loadPromise;

    this.status = "loading";
    this.error = null;

    this.loadPromise = (async () => {
      try {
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
