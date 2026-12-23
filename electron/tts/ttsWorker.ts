import * as os from "node:os";
import { KokoroService } from "./kokoroService";

// The model uses every core while it loads and speaks. Below normal, the window always goes first.
os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);

/**
 * Entry point of the voice process. Kokoro's inference is synchronous native code:
 * in the main process it froze the whole app until the audio was ready.
 */
const service = new KokoroService(process.argv[2]);

const handlers = {
  status: () => service.getSnapshot(),
  setVoice: (voice: string) => service.setVoice(voice),
  prefetch: async () => {
    await service.ensureModel().catch(() => {}); // the snapshot carries the error
    return service.getSnapshot();
  },
  synthesize: (text: string, voice?: string) => service.synthesize(text, voice),
};

export type TtsHandlers = typeof handlers;
export type TtsRequest = { id: number; method: keyof TtsHandlers; args: unknown[] };
export type TtsReply = { id: number; result?: unknown; error?: string };

process.parentPort.on("message", async ({ data }: { data: TtsRequest }) => {
  const { id, method, args } = data;
  try {
    const handler = handlers[method] as (...a: unknown[]) => unknown;
    process.parentPort.postMessage({ id, result: await handler(...args) });
  } catch (err) {
    process.parentPort.postMessage({
      id,
      error: err instanceof Error ? err.message : "Voice generation failed.",
    });
  }
});
