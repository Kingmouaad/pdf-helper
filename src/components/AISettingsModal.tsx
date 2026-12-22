import React, { useState } from "react";
import { useEscapeKey } from "../hooks/useEscapeKey";
import {
  PROVIDER_PRESETS,
  TARGET_LANGUAGE_OPTIONS,
} from "../shared/presets";
import type {
  AIStateSnapshot,
  LocalModelInfo,
  ProviderSummary,
} from "../shared/types";
import {
  btn,
  CHECKBOX,
  ERROR_BANNER,
  FIELD_LABEL,
  FORM_GRID,
  INPUT,
  MODAL_BACKDROP,
  MODAL_BODY,
  MODAL_CARD,
  MODAL_HEADER,
  MODAL_TITLE,
  MUTED,
  PILL,
  PILL_MUTED,
  providerBadge,
} from "./ui";

interface AISettingsModalProps {
  aiState: AIStateSnapshot;
  onUpdateState: (next: AIStateSnapshot) => void;
  onClose: () => void;
}

export const AISettingsModal: React.FC<AISettingsModalProps> = ({
  aiState,
  onUpdateState,
  onClose,
}) => {
  useEscapeKey(onClose);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [label, setLabel] = useState("Local LM Studio");
  const [providerType, setProviderType] = useState<
    "openai-compatible" | "lm-studio-v1"
  >("lm-studio-v1");
  const [kind, setKind] = useState<"local" | "cloud">("local");
  const [baseUrl, setBaseUrl] = useState("http://127.0.0.1:1234");
  const [model, setModel] = useState("auto");
  const [apiKey, setApiKey] = useState("");
  const [clearExistingKey, setClearExistingKey] = useState(false);

  const [localModels, setLocalModels] = useState<LocalModelInfo[]>([]);
  const [loadingModels, setLoadingModels] = useState(false);

  const [testResults, setTestResults] = useState<
    Record<string, { loading: boolean; ok?: boolean; error?: string }>
  >({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const applyPreset = (presetId: string) => {
    const preset = PROVIDER_PRESETS.find((p) => p.presetId === presetId);
    if (!preset) return;
    setEditingId(undefined);
    setLabel(preset.label);
    setProviderType(preset.type);
    setKind(preset.kind);
    setBaseUrl(preset.baseUrl);
    setModel(preset.defaultModel);
    setApiKey("");
    setClearExistingKey(false);
    setLocalModels([]);
    setFormError(null);
  };

  const startEdit = (provider: ProviderSummary) => {
    setEditingId(provider.id);
    setLabel(provider.label);
    setProviderType(provider.type);
    setKind(provider.kind);
    setBaseUrl(provider.baseUrl);
    setModel(provider.model);
    setApiKey("");
    setClearExistingKey(false);
    setLocalModels([]);
    setFormError(null);
  };

  const resetForm = () => {
    setEditingId(undefined);
    setLabel("Local LM Studio");
    setProviderType("lm-studio-v1");
    setKind("local");
    setBaseUrl("http://127.0.0.1:1234");
    setModel("auto");
    setApiKey("");
    setClearExistingKey(false);
    setLocalModels([]);
    setFormError(null);
  };

  const handleFetchLocalModels = async () => {
    setLoadingModels(true);
    setFormError(null);
    try {
      const models = await window.pdfReaderAPI.listLocalModels(baseUrl);
      setLocalModels(models);
      if (models.length === 0) {
        setFormError("Connected, but no LLM models found at /api/v1/models.");
      }
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : "Could not reach /api/v1/models at that URL."
      );
    } finally {
      setLoadingModels(false);
    }
  };

  const handleSaveProvider = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim() || !baseUrl.trim() || !model.trim()) {
      setFormError("Label, Base URL, and Model are required.");
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      const next = await window.pdfReaderAPI.saveProvider({
        id: editingId,
        label: label.trim(),
        type: providerType,
        kind,
        baseUrl: baseUrl.trim(),
        model: model.trim(),
        apiKey: clearExistingKey
          ? ""
          : apiKey.trim()
            ? apiKey.trim()
            : undefined,
      });
      onUpdateState(next);
      resetForm();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Failed to save provider."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async (id: string) => {
    setTestResults((prev) => ({ ...prev, [id]: { loading: true } }));
    const res = await window.pdfReaderAPI.testProvider(id);
    setTestResults((prev) => ({
      ...prev,
      [id]: { loading: false, ok: res.ok, error: res.error },
    }));
  };

  const handleDelete = async (id: string) => {
    const next = await window.pdfReaderAPI.deleteProvider(id);
    onUpdateState(next);
    if (editingId === id) resetForm();
  };

  const handleMoveFallback = async (id: string, delta: -1 | 1) => {
    const currentIds = aiState.providers.map((p) => p.id);
    const ordered = [
      ...aiState.settings.fallbackOrder.filter((fid) =>
        currentIds.includes(fid)
      ),
      ...currentIds.filter((cid) => !aiState.settings.fallbackOrder.includes(cid)),
    ];
    const idx = ordered.indexOf(id);
    const targetIdx = idx + delta;
    if (idx === -1 || targetIdx < 0 || targetIdx >= ordered.length) return;
    [ordered[idx], ordered[targetIdx]] = [ordered[targetIdx], ordered[idx]];
    const next = await window.pdfReaderAPI.setFallbackOrder(ordered);
    onUpdateState(next);
  };

  const orderedProviders = [...aiState.providers].sort((a, b) => {
    const ai = aiState.settings.fallbackOrder.indexOf(a.id);
    const bi = aiState.settings.fallbackOrder.indexOf(b.id);
    return (ai === -1 ? 999 : ai) - (bi === -1 ? 999 : bi);
  });

  return (
    <div className={MODAL_BACKDROP} data-modal="" onMouseDown={onClose}>
      <div
        className={`max-w-[720px] ${MODAL_CARD}`}
        data-ui="modal"
        role="dialog"
        aria-modal="true"
        aria-label="AI Settings"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className={MODAL_HEADER}>
          <h2 className={MODAL_TITLE}>AI Providers & Translation Settings</h2>
          <button
            type="button"
            className={btn("ghost", "icon")}
            onClick={onClose}
            aria-label="Close"
          >
            ×
          </button>
        </div>

        <div className={MODAL_BODY}>
          {/* Target language */}
          <section className="flex flex-col gap-2 border-b border-line pb-3.5 last:border-b-0 last:pb-0">
            <label className={FIELD_LABEL} htmlFor="target-lang-select">
              Translation Target Language
            </label>
            <div className="flex items-center gap-2">
              <select
                id="target-lang-select"
                className={INPUT}
                value={
                  TARGET_LANGUAGE_OPTIONS.some(
                    (o) => o.code === aiState.settings.targetLanguage
                  )
                    ? aiState.settings.targetLanguage
                    : "custom"
                }
                onChange={(e) => {
                  const val = e.target.value;
                  if (val !== "custom") {
                    void window.pdfReaderAPI
                      .setTargetLanguage(val)
                      .then(onUpdateState);
                  }
                }}
              >
                {TARGET_LANGUAGE_OPTIONS.map((opt) => (
                  <option key={opt.code} value={opt.code}>
                    {opt.label}
                  </option>
                ))}
                <option value="custom">Custom code…</option>
              </select>
              <input
                type="text"
                className={INPUT}
                style={{ maxWidth: "120px" }}
                value={aiState.settings.targetLanguage}
                onChange={(e) => {
                  void window.pdfReaderAPI
                    .setTargetLanguage(e.target.value)
                    .then(onUpdateState);
                }}
                placeholder="e.g. ar"
                aria-label="Language code"
              />
            </div>
          </section>

          {/* Configured Providers */}
          <section className="flex flex-col gap-2 border-b border-line pb-3.5 last:border-b-0 last:pb-0">
            <h3 className="text-base font-bold">Configured Providers & Fallback Order</h3>
            <p className={`my-[1em] ${MUTED}`}>
              The active provider runs first; on errors or HTTP 429 rate limits,
              requests automatically fall back down this list. Local models
              default to <code>http://127.0.0.1:1234</code> via{" "}
              <code>/api/v1/chat</code>. API keys are encrypted with Electron{" "}
              <code>safeStorage</code>.
            </p>

            {orderedProviders.length === 0 ? (
              <div className="rounded-lg border border-dashed border-line bg-app p-3 text-sm text-muted">
                No AI providers configured yet. Use a preset below to add one, or
                continue using dictionary-only mode.
              </div>
            ) : (
              <ul className="flex flex-col gap-2">
                {orderedProviders.map((p, index) => {
                  const isActive = aiState.settings.activeProviderId === p.id;
                  const testState = testResults[p.id];
                  return (
                    <li
                      key={p.id}
                      className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-app px-3 py-2.5 ${
                        isActive ? "border-accent" : "border-line"
                      }`}
                    >
                      <div className="min-w-0 flex-[1_1_240px]">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <strong>{p.label}</strong>
                          <span
                            className={providerBadge(p.kind)}
                          >
                            {p.kind}
                          </span>
                          <span className={`${PILL} border border-line text-muted`}>
                            {p.type === "lm-studio-v1" ? "/api/v1" : "OpenAI /v1"}
                          </span>
                          {isActive && (
                            <span className={`${PILL} bg-accent/22 text-[#a9c8ff]`}>Active</span>
                          )}
                          {p.hasApiKey && (
                            <span className={PILL_MUTED}>Key stored</span>
                          )}
                        </div>
                        <div className="mt-[3px] flex gap-1.5 overflow-hidden text-xs text-ellipsis text-muted">
                          <span>{p.model}</span>
                          <span>·</span>
                          <span>{p.baseUrl}</span>
                        </div>
                        {testState && !testState.loading && (
                          <div className={`mt-1 text-xs ${testState.ok ? "text-[#6ee7b7]" : "text-[#fca5a5]"}`}>
                            {testState.ok
                              ? "Connection successful ✓"
                              : `Failed: ${testState.error}`}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-[5px]">
                        {!isActive && (
                          <button
                            type="button"
                            className={btn("primary", "xs")}
                            onClick={() => {
                              void window.pdfReaderAPI
                                .setActiveProvider(p.id)
                                .then(onUpdateState);
                            }}
                          >
                            Set Active
                          </button>
                        )}
                        <button
                          type="button"
                          className={btn("ghost", "xs")}
                          disabled={testState?.loading}
                          onClick={() => {
                            void handleTest(p.id);
                          }}
                        >
                          {testState?.loading ? "Testing…" : "Test"}
                        </button>
                        <button
                          type="button"
                          className={btn("ghost", "xs")}
                          disabled={index === 0}
                          onClick={() => {
                            void handleMoveFallback(p.id, -1);
                          }}
                          title="Move higher in fallback order"
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          className={btn("ghost", "xs")}
                          disabled={index === orderedProviders.length - 1}
                          onClick={() => {
                            void handleMoveFallback(p.id, 1);
                          }}
                          title="Move lower in fallback order"
                        >
                          ↓
                        </button>
                        <button
                          type="button"
                          className={btn("ghost", "xs")}
                          onClick={() => startEdit(p)}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className={btn("danger", "xs")}
                          onClick={() => {
                            void handleDelete(p.id);
                          }}
                        >
                          Delete
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Add / Edit Provider Form */}
          <section className="flex flex-col gap-2 border-b border-line pb-3.5 last:border-b-0 last:pb-0">
            <h3 className="text-base font-bold">{editingId ? "Edit Provider" : "Add Provider"}</h3>
            <div className="flex flex-wrap gap-1.5">
              {PROVIDER_PRESETS.map((preset) => (
                <button
                  key={preset.presetId}
                  type="button"
                  className={btn("ghost", "xs")}
                  onClick={() => applyPreset(preset.presetId)}
                  title={preset.note}
                >
                  + {preset.label}
                </button>
              ))}
            </div>

            <form onSubmit={(e) => void handleSaveProvider(e)}>
              {formError && <div className={`mb-4 ${ERROR_BANNER}`}>{formError}</div>}
              <div className={FORM_GRID}>
                <div>
                  <label className={FIELD_LABEL}>Display Name</label>
                  <input
                    className={INPUT}
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    placeholder="e.g. Local LM Studio"
                  />
                </div>
                <div>
                  <label className={FIELD_LABEL}>API Protocol</label>
                  <select
                    className={INPUT}
                    value={providerType}
                    onChange={(e) =>
                      setProviderType(
                        e.target.value === "lm-studio-v1"
                          ? "lm-studio-v1"
                          : "openai-compatible"
                      )
                    }
                  >
                    <option value="lm-studio-v1">
                      LM Studio Native (/api/v1/chat)
                    </option>
                    <option value="openai-compatible">
                      OpenAI-Compatible (/chat/completions)
                    </option>
                  </select>
                </div>
                <div>
                  <label className={FIELD_LABEL}>Privacy Kind</label>
                  <select
                    className={INPUT}
                    value={kind}
                    onChange={(e) =>
                      setKind(e.target.value === "cloud" ? "cloud" : "local")
                    }
                  >
                    <option value="local">Local (stays on machine)</option>
                    <option value="cloud">Cloud (sends page snippet)</option>
                  </select>
                </div>
                <div>
                  <label className={FIELD_LABEL}>Endpoint Base URL</label>
                  <input
                    className={INPUT}
                    value={baseUrl}
                    onChange={(e) => setBaseUrl(e.target.value)}
                    placeholder="http://127.0.0.1:1234"
                  />
                </div>
                <div>
                  <label className={FIELD_LABEL}>Model Name</label>
                  <div className="flex items-center gap-2">
                    <input
                      className={INPUT}
                      value={model}
                      onChange={(e) => setModel(e.target.value)}
                      placeholder="auto (loaded model) or model key"
                    />
                    {providerType === "lm-studio-v1" && (
                      <button
                        type="button"
                        className={btn("ghost", "xs")}
                        style={{ flexShrink: 0, height: "34px" }}
                        disabled={loadingModels}
                        onClick={() => void handleFetchLocalModels()}
                      >
                        {loadingModels ? "Loading…" : "Fetch"}
                      </button>
                    )}
                  </div>
                  {localModels.length > 0 && (
                    <select
                      className={INPUT}
                      style={{ marginTop: "6px" }}
                      value={model}
                      onChange={(e) => setModel(e.target.value)}
                    >
                      <option value="auto">
                        auto (use currently loaded model)
                      </option>
                      {localModels.map((m) => (
                        <option key={m.key} value={m.key}>
                          {m.displayName} ({m.key})
                          {m.loaded ? " [loaded]" : ""}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                <div>
                  <label className={FIELD_LABEL}>
                    API Key{" "}
                    {editingId
                      ? "(leave blank to keep existing)"
                      : "(optional for local)"}
                  </label>
                  <input
                    type="password"
                    className={INPUT}
                    value={apiKey}
                    onChange={(e) => {
                      setApiKey(e.target.value);
                      if (e.target.value) setClearExistingKey(false);
                    }}
                    placeholder={
                      kind === "local" ? "Not required for local" : "Paste API key"
                    }
                  />
                  {editingId && (
                    <label
                      className={CHECKBOX}
                      style={{ marginTop: "4px" }}
                    >
                      <input
                        type="checkbox"
                        checked={clearExistingKey}
                        onChange={(e) => setClearExistingKey(e.target.checked)}
                      />
                      <span>Remove stored API key</span>
                    </label>
                  )}
                </div>
              </div>

              <div className="flex justify-end gap-2">
                {editingId && (
                  <button
                    type="button"
                    className={btn("ghost")}
                    onClick={resetForm}
                  >
                    Cancel Edit
                  </button>
                )}
                <button
                  type="submit"
                  className={btn("primary")}
                  disabled={saving}
                >
                  {saving
                    ? "Saving…"
                    : editingId
                      ? "Update Provider"
                      : "Save Provider"}
                </button>
              </div>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
};
