import {
  loadPreferredVoice,
  savePreferredVoice,
  type KokoroVoiceId,
} from "./voices";
import type { TtsStatusSnapshot } from "../shared/voices";

let currentVoice: KokoroVoiceId = loadPreferredVoice();
let lastStatus: TtsStatusSnapshot = {
  status: "idle",
  error: null,
  voice: currentVoice,
};
const statusListeners = new Set<() => void>();

function notifyStatus(): void {
  for (const listener of statusListeners) {
    listener();
  }
}

function applySnapshot(snap: TtsStatusSnapshot): void {
  lastStatus = snap;
  currentVoice = snap.voice;
  notifyStatus();
}

export function subscribeTtsStatus(listener: () => void): () => void {
  statusListeners.add(listener);
  return () => {
    statusListeners.delete(listener);
  };
}

export function getTtsStatus(): TtsStatusSnapshot {
  return lastStatus;
}

export function initPreferredVoice(): KokoroVoiceId {
  currentVoice = loadPreferredVoice();
  lastStatus = { ...lastStatus, voice: currentVoice };
  return currentVoice;
}

export function getCurrentVoice(): KokoroVoiceId {
  return currentVoice;
}

export async function setCurrentVoice(
  voice: KokoroVoiceId
): Promise<TtsStatusSnapshot> {
  currentVoice = voice;
  savePreferredVoice(voice);
  const snap = await window.pdfReaderAPI.setTtsVoice(voice);
  applySnapshot(snap);
  return snap;
}

export async function refreshTtsStatus(): Promise<TtsStatusSnapshot> {
  const snap = await window.pdfReaderAPI.getTtsStatus();
  applySnapshot(snap);
  return snap;
}

/** Warm the model in the Electron main process. */
export function prefetchKokoroModel(): void {
  void (async () => {
    applySnapshot({ ...lastStatus, status: "loading", error: null });
    try {
      // Sync preferred voice before load
      await window.pdfReaderAPI.setTtsVoice(currentVoice);
      const snap = await window.pdfReaderAPI.prefetchTts();
      applySnapshot(snap);
    } catch (err) {
      applySnapshot({
        status: "error",
        error: err instanceof Error ? err.message : "Failed to load voice model.",
        voice: currentVoice,
      });
    }
  })();
}

// Generated audio is kept, so hearing something again is instant. Lasts until the app closes.
// ponytail: the last 100 clips in memory (under ~200 MB); save to disk if it must survive a restart.
const clips = new Map<string, Promise<Blob>>();
const MAX_CLIPS = 100;

export function synthesizeWithKokoro(
  text: string,
  voice: KokoroVoiceId = currentVoice
): Promise<Blob> {
  const key = `${voice}\n${text}`;
  let clip = clips.get(key);
  if (!clip) {
    clip = generateClip(text, voice);
    clip.catch(() => clips.delete(key)); // a failure must be retried next time
  }
  clips.delete(key); // re-inserted last, so the first key is the least recently used
  clips.set(key, clip);
  if (clips.size > MAX_CLIPS) clips.delete(clips.keys().next().value!);
  return clip;
}

async function generateClip(text: string, voice: KokoroVoiceId): Promise<Blob> {
  const result = await window.pdfReaderAPI.synthesizeSpeech(text, voice);
  applySnapshot({
    status: "ready",
    error: null,
    voice: currentVoice,
  });
  // Copy into a plain typed array — IPC may hand back a Node Buffer-like view.
  const bytes = new Uint8Array(result.wav);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Blob([copy], { type: "audio/wav" });
}
