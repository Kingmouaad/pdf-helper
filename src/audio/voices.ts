import {
  DEFAULT_VOICE,
  VOICE_OPTIONS,
  isKokoroVoiceId,
  type KokoroVoiceId,
} from "../shared/voices";

export {
  DEFAULT_VOICE,
  VOICE_OPTIONS,
  isKokoroVoiceId,
  type KokoroVoiceId,
  type VoiceOption,
} from "../shared/voices";

const VOICE_KEY = "pdf-vocab-reader:kokoro-voice";

export function getVoiceLabel(id: KokoroVoiceId): string {
  const found = VOICE_OPTIONS.find((v) => v.id === id);
  return found ? `${found.label} (${found.accent})` : id;
}

export function loadPreferredVoice(): KokoroVoiceId {
  try {
    const raw = window.localStorage.getItem(VOICE_KEY);
    if (raw && isKokoroVoiceId(raw)) {
      return raw;
    }
  } catch {
    // ignore
  }
  return DEFAULT_VOICE;
}

export function savePreferredVoice(voice: KokoroVoiceId): void {
  try {
    window.localStorage.setItem(VOICE_KEY, voice);
  } catch {
    // ignore
  }
}
