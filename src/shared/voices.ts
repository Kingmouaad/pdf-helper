export type KokoroVoiceId =
  | "bf_alice"
  | "af_heart"
  | "af_bella"
  | "af_nicole"
  | "af_sarah"
  | "af_sky"
  | "af_nova"
  | "af_alloy"
  | "af_aoede"
  | "af_jessica"
  | "af_kore"
  | "af_river"
  | "am_adam"
  | "am_michael"
  | "am_fenrir"
  | "am_puck"
  | "am_echo"
  | "am_eric"
  | "am_liam"
  | "am_onyx"
  | "am_santa"
  | "bf_emma"
  | "bf_isabella"
  | "bf_lily"
  | "bm_george"
  | "bm_daniel"
  | "bm_fable"
  | "bm_lewis";

export interface VoiceOption {
  id: KokoroVoiceId;
  label: string;
  gender: "female" | "male";
  accent: "American" | "British";
}

/** Default speaker — Alice (British). */
export const DEFAULT_VOICE: KokoroVoiceId = "bf_alice";

export const VOICE_OPTIONS: VoiceOption[] = [
  { id: "bf_alice", label: "Alice", gender: "female", accent: "British" },
  { id: "af_heart", label: "Heart", gender: "female", accent: "American" },
  { id: "af_bella", label: "Bella", gender: "female", accent: "American" },
  { id: "af_nicole", label: "Nicole", gender: "female", accent: "American" },
  { id: "af_sarah", label: "Sarah", gender: "female", accent: "American" },
  { id: "af_sky", label: "Sky", gender: "female", accent: "American" },
  { id: "af_nova", label: "Nova", gender: "female", accent: "American" },
  { id: "af_alloy", label: "Alloy", gender: "female", accent: "American" },
  { id: "af_aoede", label: "Aoede", gender: "female", accent: "American" },
  { id: "af_jessica", label: "Jessica", gender: "female", accent: "American" },
  { id: "af_kore", label: "Kore", gender: "female", accent: "American" },
  { id: "af_river", label: "River", gender: "female", accent: "American" },
  { id: "bf_emma", label: "Emma", gender: "female", accent: "British" },
  { id: "bf_isabella", label: "Isabella", gender: "female", accent: "British" },
  { id: "bf_lily", label: "Lily", gender: "female", accent: "British" },
  { id: "am_michael", label: "Michael", gender: "male", accent: "American" },
  { id: "am_fenrir", label: "Fenrir", gender: "male", accent: "American" },
  { id: "am_puck", label: "Puck", gender: "male", accent: "American" },
  { id: "am_adam", label: "Adam", gender: "male", accent: "American" },
  { id: "am_echo", label: "Echo", gender: "male", accent: "American" },
  { id: "am_eric", label: "Eric", gender: "male", accent: "American" },
  { id: "am_liam", label: "Liam", gender: "male", accent: "American" },
  { id: "am_onyx", label: "Onyx", gender: "male", accent: "American" },
  { id: "am_santa", label: "Santa", gender: "male", accent: "American" },
  { id: "bm_george", label: "George", gender: "male", accent: "British" },
  { id: "bm_daniel", label: "Daniel", gender: "male", accent: "British" },
  { id: "bm_fable", label: "Fable", gender: "male", accent: "British" },
  { id: "bm_lewis", label: "Lewis", gender: "male", accent: "British" },
];

export function isKokoroVoiceId(value: string): value is KokoroVoiceId {
  return VOICE_OPTIONS.some((v) => v.id === value);
}

export interface TtsStatusSnapshot {
  status: "idle" | "loading" | "ready" | "error";
  error: string | null;
  voice: KokoroVoiceId;
}
