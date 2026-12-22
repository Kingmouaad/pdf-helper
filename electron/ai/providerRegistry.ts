import * as crypto from "node:crypto";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import type {
  AIStateSnapshot,
  AIToolRequest,
  AIToolResponse,
  AppSettings,
  ChatRequest,
  ContextExplanation,
  ExplainRequest,
  ExplainResult,
  LocalModelInfo,
  ProviderConfig,
  ProviderSummary,
  SaveProviderInput,
} from "../../src/shared/types";
import { fetchWithLimit } from "./fetchWithLimit";
import { runToolWithProvider, validateToolRequest } from "./aiTools";
import { fetchLmStudioModels, LMStudioV1Provider } from "./lmStudioV1Provider";
import {
  OpenAICompatibleProvider,
  VISION_ERROR,
} from "./openaiCompatibleProvider";
import type { SecretStorageBackend } from "./secretStore";

interface StoredAIConfig {
  initializedDefaultLocal?: boolean;
  settings: AppSettings;
  providers: ProviderConfig[];
}

interface ExplainCacheRecord {
  explanation: ContextExplanation;
  providerId: string;
  providerLabel: string;
  providerKind: "local" | "cloud";
  cachedAt: string;
}

export const DEFAULT_LOCAL_PROVIDER: ProviderConfig = {
  id: "default-lm-studio-local",
  label: "Local LM Studio",
  type: "lm-studio-v1",
  kind: "local",
  baseUrl: "http://127.0.0.1:1234",
  model: "auto",
};

function createEmptyStoredConfig(): StoredAIConfig {
  return {
    settings: {
      targetLanguage: "ar",
      activeProviderId: null,
      fallbackOrder: [],
    },
    providers: [],
  };
}

function createDefaultLocalStoredConfig(): StoredAIConfig {
  return {
    initializedDefaultLocal: true,
    settings: {
      targetLanguage: "ar",
      activeProviderId: DEFAULT_LOCAL_PROVIDER.id,
      fallbackOrder: [DEFAULT_LOCAL_PROVIDER.id],
    },
    providers: [{ ...DEFAULT_LOCAL_PROVIDER }],
  };
}

export function buildExplainCacheKey(
  lemmaOrSelection: string,
  sentence: string,
  targetLanguage: string
): string {
  const sentenceHash = crypto
    .createHash("sha256")
    .update(sentence.trim())
    .digest("hex")
    .slice(0, 16);
  return `${lemmaOrSelection.trim().toLowerCase()}::${sentenceHash}::${targetLanguage.trim().toLowerCase()}`;
}

function isLmStudioRootWithoutV1(baseUrl: string): boolean {
  return /^https?:\/\/(127\.0\.0\.1|localhost):1234\/?$/i.test(baseUrl.trim());
}

function migrateProviders(providers: ProviderConfig[]): {
  providers: ProviderConfig[];
  changed: boolean;
} {
  let changed = false;
  const next = providers.map((p) => {
    if (
      p.type !== "lm-studio-v1" &&
      (isLmStudioRootWithoutV1(p.baseUrl) ||
        (p.model.trim().toLowerCase() === "auto" && p.baseUrl.includes(":1234")))
    ) {
      changed = true;
      return { ...p, type: "lm-studio-v1" as const };
    }
    return p;
  });
  return { providers: next, changed };
}

export class ProviderRegistry {
  private readonly configPath: string;
  private readonly cachePath: string;
  private readonly secretStore: SecretStorageBackend;
  private readonly fetchImpl: typeof fetch;
  private readonly seedDefaultLocal: boolean;
  private state: StoredAIConfig = createEmptyStoredConfig();
  private explainCache = new Map<string, ExplainCacheRecord>();
  private loaded = false;
  private writeQueue: Promise<void> = Promise.resolve();

  constructor(
    userDataDir: string,
    secretStore: SecretStorageBackend,
    fetchImpl: typeof fetch = fetch,
    options?: { seedDefaultLocal?: boolean }
  ) {
    this.configPath = path.join(userDataDir, "ai-providers.json");
    this.cachePath = path.join(userDataDir, "explain-cache.json");
    this.secretStore = secretStore;
    this.fetchImpl = fetchImpl;
    this.seedDefaultLocal = options?.seedDefaultLocal ?? true;
  }

  async ensureLoaded(): Promise<void> {
    if (this.loaded) return;

    let shouldPersistSeed = false;
    try {
      const raw = await fs.readFile(this.configPath, "utf8");
      const parsed = JSON.parse(raw) as Partial<StoredAIConfig>;
      if (parsed && typeof parsed === "object") {
        const rawProviders = Array.isArray(parsed.providers) ? parsed.providers : [];
        if (
          this.seedDefaultLocal &&
          rawProviders.length === 0 &&
          !parsed.initializedDefaultLocal
        ) {
          this.state = createDefaultLocalStoredConfig();
          this.state.settings.targetLanguage =
            parsed.settings?.targetLanguage || "ar";
          shouldPersistSeed = true;
        } else {
          const migrated = migrateProviders(rawProviders);
          if (migrated.changed) {
            shouldPersistSeed = true;
          }
          this.state = {
            initializedDefaultLocal: parsed.initializedDefaultLocal,
            settings: {
              targetLanguage: parsed.settings?.targetLanguage || "ar",
              activeProviderId: parsed.settings?.activeProviderId ?? null,
              fallbackOrder: Array.isArray(parsed.settings?.fallbackOrder)
                ? parsed.settings.fallbackOrder
                : [],
            },
            providers: migrated.providers,
          };
        }
      }
    } catch {
      if (this.seedDefaultLocal) {
        this.state = createDefaultLocalStoredConfig();
        shouldPersistSeed = true;
      } else {
        this.state = createEmptyStoredConfig();
      }
    }

    try {
      const rawCache = await fs.readFile(this.cachePath, "utf8");
      const parsedCache = JSON.parse(rawCache) as Record<string, ExplainCacheRecord>;
      if (parsedCache && typeof parsedCache === "object") {
        this.explainCache = new Map(Object.entries(parsedCache));
      }
    } catch {
      this.explainCache = new Map();
    }

    this.loaded = true;
    if (shouldPersistSeed) {
      await this.persistConfig();
    }
  }

  private async persistConfig(): Promise<void> {
    await this.write(this.configPath, () => this.state);
  }

  private async persistCache(): Promise<void> {
    while (this.explainCache.size > 500) {
      const oldestKey = this.explainCache.keys().next().value;
      if (oldestKey === undefined) break;
      this.explainCache.delete(oldestKey);
    }

    const obj = Object.fromEntries(this.explainCache.entries());
    await this.write(this.cachePath, () => obj);
  }

  /** One write at a time; a failed write rejects its caller but not the next one. */
  private async write(target: string, value: () => unknown): Promise<void> {
    const run = this.writeQueue.then(async () => {
      await fs.mkdir(path.dirname(target), { recursive: true });
      const tmp = `${target}.tmp`;
      await fs.writeFile(tmp, JSON.stringify(value(), null, 2), "utf8");
      await fs.rename(tmp, target);
    });
    this.writeQueue = run.catch(() => undefined);
    await run;
  }

  async getSnapshot(): Promise<AIStateSnapshot> {
    await this.ensureLoaded();
    const summaries: ProviderSummary[] = await Promise.all(
      this.state.providers.map(async (p) => ({
        ...p,
        hasApiKey: p.apiKeyRef ? await this.secretStore.hasSecret(p.apiKeyRef) : false,
      }))
    );

    return {
      settings: { ...this.state.settings },
      providers: summaries,
    };
  }

  async saveProvider(input: SaveProviderInput): Promise<AIStateSnapshot> {
    await this.ensureLoaded();

    const id = input.id?.trim() || crypto.randomUUID();
    const existing = this.state.providers.find((p) => p.id === id);
    const apiKeyRef = existing?.apiKeyRef || `provider:${id}`;

    if (typeof input.apiKey === "string") {
      if (input.apiKey.trim()) {
        await this.secretStore.setSecret(apiKeyRef, input.apiKey.trim());
      } else {
        await this.secretStore.deleteSecret(apiKeyRef);
      }
    }

    const hasKey = await this.secretStore.hasSecret(apiKeyRef);
    const providerType = input.type ?? existing?.type ?? "openai-compatible";
    const nextConfig: ProviderConfig = {
      id,
      label: input.label.trim() || "AI Provider",
      type: providerType,
      kind: input.kind,
      baseUrl: input.baseUrl.trim(),
      model: input.model.trim() || (providerType === "lm-studio-v1" ? "auto" : ""),
      apiKeyRef: hasKey ? apiKeyRef : undefined,
    };

    if (existing) {
      this.state.providers = this.state.providers.map((p) =>
        p.id === id ? nextConfig : p
      );
    } else {
      this.state.providers = [...this.state.providers, nextConfig];
      if (!this.state.settings.activeProviderId) {
        this.state.settings.activeProviderId = id;
      }
      if (!this.state.settings.fallbackOrder.includes(id)) {
        this.state.settings.fallbackOrder = [
          ...this.state.settings.fallbackOrder,
          id,
        ];
      }
    }

    this.state.initializedDefaultLocal = true;
    await this.persistConfig();
    return this.getSnapshot();
  }

  async deleteProvider(id: string): Promise<AIStateSnapshot> {
    await this.ensureLoaded();
    const existing = this.state.providers.find((p) => p.id === id);
    if (existing?.apiKeyRef) {
      await this.secretStore.deleteSecret(existing.apiKeyRef);
    }

    this.state.providers = this.state.providers.filter((p) => p.id !== id);
    this.state.settings.fallbackOrder = this.state.settings.fallbackOrder.filter(
      (fid) => fid !== id
    );
    if (this.state.settings.activeProviderId === id) {
      this.state.settings.activeProviderId =
        this.state.providers[0]?.id ?? null;
    }

    this.state.initializedDefaultLocal = true;
    await this.persistConfig();
    return this.getSnapshot();
  }

  async setActiveProvider(id: string | null): Promise<AIStateSnapshot> {
    await this.ensureLoaded();
    if (id !== null && !this.state.providers.some((p) => p.id === id)) {
      throw new Error(`Unknown provider id: ${id}`);
    }
    this.state.settings.activeProviderId = id;
    await this.persistConfig();
    return this.getSnapshot();
  }

  async setFallbackOrder(order: string[]): Promise<AIStateSnapshot> {
    await this.ensureLoaded();
    const validIds = new Set(this.state.providers.map((p) => p.id));
    this.state.settings.fallbackOrder = order.filter((id) => validIds.has(id));
    await this.persistConfig();
    return this.getSnapshot();
  }

  async setTargetLanguage(lang: string): Promise<AIStateSnapshot> {
    await this.ensureLoaded();
    this.state.settings.targetLanguage = lang.trim() || "ar";
    await this.persistConfig();
    return this.getSnapshot();
  }

  async listLocalModels(baseUrl: string): Promise<LocalModelInfo[]> {
    return fetchLmStudioModels(baseUrl, undefined, this.fetchImpl);
  }

  private async instantiateProvider(
    config: ProviderConfig
  ): Promise<LMStudioV1Provider | OpenAICompatibleProvider> {
    const apiKey = config.apiKeyRef
      ? (await this.secretStore.getSecret(config.apiKeyRef)) ?? undefined
      : undefined;

    // A local model may first have to load, so it gets longer.
    const limited = fetchWithLimit(config.kind === "local" ? 240_000 : 90_000, this.fetchImpl);
    if (config.type === "lm-studio-v1") {
      return new LMStudioV1Provider(config, apiKey, limited);
    }
    return new OpenAICompatibleProvider(config, apiKey, limited);
  }

  async testProvider(id: string): Promise<{ ok: boolean; error?: string }> {
    await this.ensureLoaded();
    const config = this.state.providers.find((p) => p.id === id);
    if (!config) {
      return { ok: false, error: "Provider not found" };
    }
    const provider = await this.instantiateProvider(config);
    return provider.testConnection();
  }

  private getOrderedProviderConfigs(): ProviderConfig[] {
    const orderedIds: string[] = [];
    if (this.state.settings.activeProviderId) {
      orderedIds.push(this.state.settings.activeProviderId);
    }
    for (const id of this.state.settings.fallbackOrder) {
      if (!orderedIds.includes(id)) orderedIds.push(id);
    }
    for (const p of this.state.providers) {
      if (!orderedIds.includes(p.id)) orderedIds.push(p.id);
    }

    const byId = new Map(this.state.providers.map((p) => [p.id, p]));
    return orderedIds
      .map((id) => byId.get(id))
      .filter((p): p is ProviderConfig => Boolean(p));
  }

  async explainInContext(
    req: ExplainRequest,
    lemmaForCache: string,
    signal?: AbortSignal,
    onStreamChunk?: (chunk: string, accumulated: string) => void
  ): Promise<ExplainResult> {
    await this.ensureLoaded();

    const cacheKey = buildExplainCacheKey(
      lemmaForCache || req.selection,
      req.sentence,
      req.targetLanguage
    );
    const cached = this.explainCache.get(cacheKey);
    if (cached) {
      return {
        explanation: cached.explanation,
        providerId: cached.providerId,
        providerLabel: cached.providerLabel,
        providerKind: cached.providerKind,
        fromCache: true,
        fallbackUsed: false,
      };
    }

    const candidates = this.getOrderedProviderConfigs();
    if (candidates.length === 0) {
      throw new Error(
        "No AI providers configured. Add a local or cloud provider in AI Settings."
      );
    }

    const errors: string[] = [];
    for (let i = 0; i < candidates.length; i++) {
      if (signal?.aborted) {
        throw new DOMException("Aborted", "AbortError");
      }
      const config = candidates[i];
      const provider = await this.instantiateProvider(config);
      try {
        const explanation = await provider.explainInContext(
          req,
          signal,
          onStreamChunk
        );

        this.explainCache.set(cacheKey, {
          explanation,
          providerId: config.id,
          providerLabel: config.label,
          providerKind: config.kind,
          cachedAt: new Date().toISOString(),
        });
        await this.persistCache().catch((err) => {
          console.warn("Could not save the explanation for next time:", err);
        });

        return {
          explanation,
          providerId: config.id,
          providerLabel: config.label,
          providerKind: config.kind,
          fromCache: false,
          fallbackUsed: i > 0,
        };
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          throw err;
        }
        if (signal?.aborted) {
          throw new DOMException("Aborted", "AbortError");
        }
        const msg = err instanceof Error ? err.message : String(err);
        errors.push(`${config.label}: ${msg}`);
      }
    }

    throw new Error(`All AI providers failed (${errors.join("; ")})`);
  }

  async runTool(
    input: AIToolRequest,
    signal?: AbortSignal
  ): Promise<AIToolResponse> {
    const req = validateToolRequest(input);
    await this.ensureLoaded();
    let candidates = this.getOrderedProviderConfigs();
    if (candidates.length === 0) {
      throw new Error(
        "No AI providers configured. Add a local or cloud provider in AI Settings."
      );
    }
    // Privacy: a page picture meant for a local model never falls back to a cloud one.
    if (req.tool === "explain-figure" && candidates[0].kind === "local") {
      candidates = candidates.filter((p) => p.kind === "local");
    }

    const errors: string[] = [];
    let onlyVisionErrors = true;
    for (let i = 0; i < candidates.length; i++) {
      if (signal?.aborted) {
        throw new DOMException("Aborted", "AbortError");
      }
      const config = candidates[i];
      const provider = await this.instantiateProvider(config);
      try {
        const result = await runToolWithProvider(provider, req, signal);
        return {
          result,
          providerLabel: config.label,
          providerKind: config.kind,
          fallbackUsed: i > 0,
        };
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          throw err;
        }
        if (signal?.aborted) {
          throw new DOMException("Aborted", "AbortError");
        }
        const msg = err instanceof Error ? err.message : String(err);
        onlyVisionErrors &&= msg === VISION_ERROR;
        errors.push(`${config.label}: ${msg}`);
      }
    }

    throw new Error(
      onlyVisionErrors
        ? VISION_ERROR
        : `All AI providers failed (${errors.join("; ")})`
    );
  }

  async *streamChat(
    req: ChatRequest,
    signal?: AbortSignal
  ): AsyncIterable<{
    chunk: string;
    providerLabel: string;
    providerKind: "local" | "cloud";
    fallbackUsed: boolean;
  }> {
    await this.ensureLoaded();
    const candidates = this.getOrderedProviderConfigs();
    if (candidates.length === 0) {
      throw new Error(
        "No AI providers configured. Add a local or cloud provider in AI Settings."
      );
    }

    const errors: string[] = [];
    for (let i = 0; i < candidates.length; i++) {
      if (signal?.aborted) {
        throw new DOMException("Aborted", "AbortError");
      }
      const config = candidates[i];
      const provider = await this.instantiateProvider(config);
      let yieldedAny = false;
      try {
        for await (const chunk of provider.chat(req, signal)) {
          yieldedAny = true;
          yield {
            chunk,
            providerLabel: config.label,
            providerKind: config.kind,
            fallbackUsed: i > 0,
          };
        }
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          throw err;
        }
        if (signal?.aborted || yieldedAny) {
          throw err;
        }
        const msg = err instanceof Error ? err.message : String(err);
        errors.push(`${config.label}: ${msg}`);
      }
    }

    throw new Error(`All AI providers failed (${errors.join("; ")})`);
  }
}
