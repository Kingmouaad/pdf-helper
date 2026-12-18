import { getCurrentVoice, synthesizeWithKokoro } from "./kokoroTts";
import type { KokoroVoiceId } from "./voices";

let activeAudio: HTMLAudioElement | null = null;
let activeObjectUrl: string | null = null;
let speakGeneration = 0;

export function stopPronunciation(): void {
  speakGeneration += 1;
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

function speakWithBrowserTTS(text: string): boolean {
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
