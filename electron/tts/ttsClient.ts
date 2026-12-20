import { utilityProcess, type UtilityProcess } from "electron";
import * as path from "node:path";
import type { TtsHandlers, TtsReply } from "./ttsWorker";

type Pending = { resolve: (value: any) => void; reject: (err: Error) => void };
type Result<M extends keyof TtsHandlers> = Promise<Awaited<ReturnType<TtsHandlers[M]>>>;

/** Main-process side of the voice process. Starts it on first use, restarts it if it dies. */
export class TtsClient {
  private child: UtilityProcess | null = null;
  private readonly pending = new Map<number, Pending>();
  private nextId = 0;

  constructor(private readonly modelCacheDir?: string) {}

  getSnapshot(): Result<"status"> {
    return this.call("status");
  }

  setVoice(voice: string): Result<"setVoice"> {
    return this.call("setVoice", voice);
  }

  prefetch(): Result<"prefetch"> {
    return this.call("prefetch");
  }

  synthesize(text: string, voice?: string): Result<"synthesize"> {
    return this.call("synthesize", text, voice);
  }

  private call(method: keyof TtsHandlers, ...args: unknown[]): Promise<any> {
    const child = (this.child ??= this.start());
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      child.postMessage({ id, method, args });
    });
  }

  private start(): UtilityProcess {
    const child = utilityProcess.fork(
      path.join(__dirname, "ttsWorker.js"),
      this.modelCacheDir ? [this.modelCacheDir] : [],
      { serviceName: "Voice" }
    );
    child.on("message", ({ id, result, error }: TtsReply) => {
      const request = this.pending.get(id);
      this.pending.delete(id);
      if (error === undefined) request?.resolve(result);
      else request?.reject(new Error(error));
    });
    child.on("exit", () => {
      this.child = null;
      for (const request of this.pending.values()) {
        request.reject(new Error("The voice process stopped unexpectedly."));
      }
      this.pending.clear();
    });
    return child;
  }
}
