import type { ProviderPreset } from "./types";

export const PROVIDER_PRESETS: ProviderPreset[] = [
  {
    presetId: "lm-studio-v1",
    label: "LM Studio Local (/api/v1)",
    type: "lm-studio-v1",
    kind: "local",
    baseUrl: "http://127.0.0.1:1234",
    defaultModel: "auto",
    requiresKey: false,
    note: "Default local endpoint using GET /api/v1/models and POST /api/v1/chat.",
  },
  {
    presetId: "ollama",
    label: "Ollama (OpenAI /v1)",
    type: "openai-compatible",
    kind: "local",
    baseUrl: "http://localhost:11434/v1",
    defaultModel: "llama3.1:8b",
    requiresKey: false,
    note: "Runs locally via Ollama OpenAI-compatible endpoint.",
  },
  {
    presetId: "gemini",
    label: "Google Gemini (Cloud)",
    type: "openai-compatible",
    kind: "cloud",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    defaultModel: "gemini-2.5-flash",
    requiresKey: true,
    note: "Uses Google AI Studio OpenAI-compatible endpoint. Page snippets are sent to Google.",
  },
  {
    presetId: "custom",
    label: "Custom OpenAI-Compatible",
    type: "openai-compatible",
    kind: "cloud",
    baseUrl: "https://api.openai.com/v1",
    defaultModel: "gpt-4o-mini",
    requiresKey: true,
    note: "Any OpenAI-compatible /chat/completions endpoint.",
  },
];

export const TARGET_LANGUAGE_OPTIONS = [
  { code: "ar", label: "Arabic (العربية)" },
  { code: "fr", label: "French (Français)" },
  { code: "es", label: "Spanish (Español)" },
  { code: "de", label: "German (Deutsch)" },
  { code: "tr", label: "Turkish (Türkçe)" },
  { code: "zh", label: "Chinese (中文)" },
  { code: "ja", label: "Japanese (日本語)" },
];
