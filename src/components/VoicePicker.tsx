import React, { useEffect, useState } from "react";
import {
  getCurrentVoice,
  getTtsStatus,
  prefetchKokoroModel,
  setCurrentVoice,
  subscribeTtsStatus,
} from "../audio/kokoroTts";
import { VOICE_OPTIONS, type KokoroVoiceId } from "../audio/voices";

interface VoicePickerProps {
  compact?: boolean;
  className?: string;
}

export const VoicePicker: React.FC<VoicePickerProps> = ({
  compact = false,
  className,
}) => {
  const [voice, setVoice] = useState<KokoroVoiceId>(() => getCurrentVoice());
  const [status, setStatus] = useState(() => getTtsStatus().status);
  const [error, setError] = useState<string | null>(() => getTtsStatus().error);

  useEffect(() => {
    return subscribeTtsStatus(() => {
      const snap = getTtsStatus();
      setVoice(snap.voice);
      setStatus(snap.status);
      setError(snap.error);
    });
  }, []);

  const handleChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const next = e.target.value as KokoroVoiceId;
    setVoice(next);
    void setCurrentVoice(next);
  };

  return (
    <label
      className={`inline-flex min-w-0 items-center gap-1.5 ${className ?? ""}`.trim()}
      title={
        error
          ? `Voice error: ${error}`
          : status === "loading"
            ? "Loading local Kokoro voice model…"
            : "Local Kokoro voice speaker"
      }
    >
      {!compact && <span className="shrink-0 text-2xs text-muted">Voice</span>}
      <select
        className={`rounded-md border border-line bg-app px-1.5 [font-family:revert] text-xs leading-[normal] text-ink ${
          compact ? "h-11 max-w-[150px]" : "h-[26px] max-w-[180px]"
        }`}
        value={voice}
        onChange={handleChange}
        aria-label="Choose speaking voice"
      >
        {VOICE_OPTIONS.map((opt) => (
          <option key={opt.id} value={opt.id}>
            {opt.label} · {opt.accent} {opt.gender === "female" ? "♀" : "♂"}
          </option>
        ))}
      </select>
      {status === "loading" && (
        <span className="text-xs text-muted" title="Loading local voice model">
          …
        </span>
      )}
      {status === "error" && (
        <button
          type="button"
          className="cursor-pointer whitespace-nowrap text-danger-ink hover:underline"
          title={error ?? "Voice model failed to load — click to retry"}
          onClick={(e) => {
            e.preventDefault();
            prefetchKokoroModel();
          }}
        >
          ! retry
        </button>
      )}
    </label>
  );
};
