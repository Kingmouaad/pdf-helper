import { getCurrentVoice, synthesizeWithKokoro } from "./kokoroTts";
import type { KokoroVoiceId } from "./voices";

let activeAudio: HTMLAudioElement | null = null;
let activeObjectUrl: string | null = null;
let speakGeneration = 0;
// Settles the clip being awaited: pause() alone never fires "ended".
let releaseActive: (() => void) | null = null;

export function stopPronunciation(): void {
  speakGeneration += 1;
  releaseActive?.();
  releaseActive = null;
  if (activeAudio) {
    activeAudio.pause();
    activeAudio.currentTime = 0;
    activeAudio = null;
  }
  if (activeObjectUrl) {
    URL.revokeObjectURL(activeObjectUrl);
    activeObjectUrl = null;
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}

function pickEnglishVoice(): SpeechSynthesisVoice | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return null;
  }
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;

  return (
    voices.find((v) => v.lang.toLowerCase() === "en-us") ??
    voices.find((v) => v.lang.toLowerCase() === "en-gb") ??
    voices.find((v) => v.lang.toLowerCase().startsWith("en")) ??
    null
  );
}

function speakWithBrowserTTS(text: string, onEnd?: () => void): boolean {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return false;
  }
  const clean = text.trim();
  if (!clean) return false;

  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(clean);
  utterance.lang = "en-US";
  utterance.rate = 0.95;

  const voice = pickEnglishVoice();
  if (voice) {
    utterance.voice = voice;
  }

  if (onEnd) utterance.onend = utterance.onerror = onEnd;
  window.speechSynthesis.speak(utterance);
  return true;
}

async function playBlob(blob: Blob, generation: number): Promise<void> {
  if (generation !== speakGeneration) return;

  const url = URL.createObjectURL(blob);
  activeObjectUrl = url;
  const audio = new Audio(url);
  activeAudio = audio;

  await new Promise<void>((resolve, reject) => {
    releaseActive = resolve;
    audio.onended = () => {
      if (activeAudio === audio) {
        activeAudio = null;
      }
      if (activeObjectUrl === url) {
        URL.revokeObjectURL(url);
        activeObjectUrl = null;
      }
      resolve();
    };
    audio.onerror = () => {
      reject(new Error("Audio playback failed."));
    };
    void audio.play().catch(reject);
  });
}

/**
 * Pronounce text with the local Kokoro voice (main-process model),
 * falling back to dictionary audio URL, then browser speechSynthesis.
 */
export async function playPronunciation(
  text: string,
  audioUrl?: string,
  options?: { preferDictionaryAudio?: boolean; voice?: KokoroVoiceId }
): Promise<"kokoro" | "audio" | "tts" | "unavailable"> {
  stopPronunciation();
  const generation = speakGeneration;
  const clean = text.trim();
  if (!clean) return "unavailable";

  const preferDict = options?.preferDictionaryAudio ?? false;
  const voice = options?.voice ?? getCurrentVoice();

  if (preferDict && audioUrl) {
    try {
      const audio = new Audio(audioUrl);
      activeAudio = audio;
      await audio.play();
      return "audio";
    } catch {
      activeAudio = null;
    }
  }

  try {
    const blob = await synthesizeWithKokoro(clean, voice);
    if (generation !== speakGeneration) return "unavailable";
    await playBlob(blob, generation);
    return "kokoro";
  } catch (err) {
    // A newer pronunciation took over (stopPronunciation paused us): not a failure, don't fall back.
    if (generation !== speakGeneration) return "unavailable";
    // Fall through to dictionary audio / browser TTS, but don't hide why.
    console.warn("Kokoro playback failed, falling back:", err);
  }

  if (audioUrl) {
    try {
      const audio = new Audio(audioUrl);
      activeAudio = audio;
      await audio.play();
      return "audio";
    } catch {
      activeAudio = null;
    }
  }

  return speakWithBrowserTTS(clean) ? "tts" : "unavailable";
}

/**
 * Cut text into speakable chunks, one sentence each (long ones are cut at a space).
 * Kokoro speaks English only, so Arabic script is removed.
 */
export function splitSentences(text: string, max = 300): string[] {
  const english = text.replace(
    /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]+/g,
    " "
  );
  const pieces = new RegExp(`.{1,${max}}(?=\\s|$)|.{1,${max}}`, "g");
  return Array.from(
    new Intl.Segmenter("en", { granularity: "sentence" }).segment(english),
    ({ segment }) => segment.replace(/\s+/g, " ").trim()
  )
    .flatMap((sentence) => sentence.match(pieces) ?? [])
    .map((chunk) => chunk.trim())
    .filter((chunk) => /[A-Za-z0-9]/.test(chunk));
}

/**
 * Read long text in one go: every sentence is prepared first, then they play back to back.
 * (Sentence by sentence because the model silently cuts off long input.)
 * stopPronunciation() cancels it. Returns false if nothing could be spoken.
 */
export async function speakSentences(
  text: string,
  onProgress?: (ready: number, total: number) => void
): Promise<boolean> {
  stopPronunciation();
  const generation = speakGeneration;
  const chunks = splitSentences(text);
  const voice = getCurrentVoice();
  let i = 0;
  try {
    const clips: Blob[] = [];
    for (const chunk of chunks) {
      onProgress?.(clips.length, chunks.length);
      clips.push(await synthesizeWithKokoro(chunk, voice));
      if (generation !== speakGeneration) return true;
    }
    onProgress?.(clips.length, chunks.length);
    for (; i < clips.length; i++) {
      await playBlob(clips[i], generation);
      if (generation !== speakGeneration) return true;
    }
  } catch (err) {
    if (generation !== speakGeneration) return true;
    console.warn("Kokoro playback failed, falling back:", err);
    return new Promise<boolean>((resolve) => {
      releaseActive = () => resolve(true);
      const rest = chunks.slice(i).join(" ");
      if (!speakWithBrowserTTS(rest, () => resolve(true))) resolve(false);
    });
  }
  return chunks.length > 0;
}
