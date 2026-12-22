import type {
  AIProvider,
  ChatRequest,
  ContextExplanation,
  ExplainRequest,
  LocalModelInfo,
  ProviderConfig,
} from "../../src/shared/types";
import {
  buildChatMessages,
  buildExplainMessages,
  parseAndValidateContextExplanation,
  ProviderHttpError,
  VISION_ERROR,
  type ToolPrompt,
} from "./openaiCompatibleProvider";

export function normalizeLmStudioRootUrl(baseUrl: string): string {
  return baseUrl
    .trim()
    .replace(/\/+$/, "")
    .replace(/\/api\/v1$/i, "")
    .replace(/\/v1$/i, "");
}

interface LmStudioModelsResponse {
  models?: Array<{
    type?: string;
    key?: string;
    display_name?: string;
    params_string?: string | null;
    size_bytes?: number;
    loaded_instances?: Array<{ id?: string }>;
    capabilities?: { vision?: boolean; trained_for_tool_use?: boolean };
  }>;
}

interface LmStudioChatResponse {
  model_instance_id?: string;
  output?: Array<{ type?: string; content?: string }>;
}

async function* parseLmStudioSseStream(
  body: ReadableStream<Uint8Array>,
  signal?: AbortSignal
): AsyncIterable<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let yieldedAny = false;
  let finalOutputText = "";

  const processLine = (line: string): string | null => {
    const trimmed = line.trim();
    if (!trimmed.startsWith("data:")) return null;
    const payload = trimmed.slice(5).trim();
    if (!payload || payload === "[DONE]") return null;

    let ev: {
      type?: string;
      content?: string;
      error?: { message?: string } | string;
      message?: string;
      result?: LmStudioChatResponse;
    };
    try {
      ev = JSON.parse(payload) as typeof ev;
    } catch {
      return null;
    }

    if (ev.type === "error") {
      const errMsg =
        typeof ev.error === "string"
          ? ev.error
          : ev.error?.message || ev.message || "LM Studio stream error";
      throw new Error(errMsg);
    }

    if (
      ev.type === "message.delta" &&
      typeof ev.content === "string" &&
      ev.content.length > 0
    ) {
      yieldedAny = true;
      return ev.content;
    }

    if (ev.type === "chat.end" && ev.result?.output) {
      const msgItem =
        ev.result.output.find((o) => o.type === "message") ??
        ev.result.output[0];
      if (typeof msgItem?.content === "string" && msgItem.content.length > 0) {
        finalOutputText = msgItem.content;
      }
    }

    return null;
  };

  try {
    while (true) {
      if (signal?.aborted) {
        throw new DOMException("Aborted", "AbortError");
      }
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? "";

      for (const line of lines) {
        const chunk = processLine(line);
        if (chunk) yield chunk;
      }
    }

    buffer += decoder.decode();
    if (buffer.trim()) {
      for (const line of buffer.split(/\r?\n/)) {
        const chunk = processLine(line);
        if (chunk) yield chunk;
      }
    }

    if (!yieldedAny && finalOutputText) {
      yield finalOutputText;
    }
  } finally {
    reader.releaseLock();
  }
}

export async function fetchLmStudioModels(
  baseUrl: string,
  apiKey?: string,
  fetchImpl: typeof fetch = fetch,
  signal?: AbortSignal
): Promise<Array<LocalModelInfo & { vision?: boolean; toolUse?: boolean; sizeBytes?: number }>> {
  const root = normalizeLmStudioRootUrl(baseUrl);
  const headers: Record<string, string> = {};
  if (apiKey) {
    headers["Authorization"] = `Bearer ${apiKey}`;
  }

  const res = await fetchImpl(`${root}/api/v1/models`, {
    method: "GET",
    headers,
    signal,
  });

  if (!res.ok) {
    throw new ProviderHttpError(
      res.status,
      `HTTP ${res.status} from ${root}/api/v1/models`
    );
  }

  const rawModels = await res.text();
  if (!rawModels.trim()) {
    throw new Error(`Empty response from ${root}/api/v1/models`);
  }
  const json = JSON.parse(rawModels) as LmStudioModelsResponse;
  const list = Array.isArray(json.models) ? json.models : [];

  return list
    .filter((m) => m && m.type === "llm" && typeof m.key === "string")
    .map((m) => ({
      key: m.key!,
      displayName: m.display_name || m.key!,
      loaded: Array.isArray(m.loaded_instances) && m.loaded_instances.length > 0,
      paramsString: m.params_string ?? undefined,
      vision: m.capabilities?.vision,
      toolUse: m.capabilities?.trained_for_tool_use,
      sizeBytes: m.size_bytes,
    }));
}

export class LMStudioV1Provider implements AIProvider {
  readonly id: string;
  readonly label: string;
  readonly kind: "local" | "cloud";
  private readonly rootUrl: string;
  private readonly configuredModel: string;
  private readonly apiKey?: string;
  private readonly fetchImpl: typeof fetch;

  constructor(
    config: ProviderConfig,
    apiKey?: string,
    fetchImpl: typeof fetch = fetch
  ) {
    this.id = config.id;
    this.label = config.label;
    this.kind = config.kind;
    this.rootUrl = normalizeLmStudioRootUrl(config.baseUrl);
    this.configuredModel = config.model.trim();
    this.apiKey = apiKey;
    this.fetchImpl = fetchImpl;
  }

  private buildHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (this.apiKey) {
      headers["Authorization"] = `Bearer ${this.apiKey}`;
    }
    return headers;
  }

  private async resolveModelId(signal?: AbortSignal): Promise<string> {
    if (this.configuredModel && this.configuredModel.toLowerCase() !== "auto") {
      return this.configuredModel;
    }

    const models = await fetchLmStudioModels(
      this.rootUrl,
      this.apiKey,
      this.fetchImpl,
      signal
    );

    const loaded = models.find((m) => m.loaded);
    if (loaded) {
      return loaded.key;
    }

    // Speech models are listed as "llm" too. Only a chat model is trained to use tools, and the
    // smallest one is the most likely to fit in memory.
    const first =
      models
        .filter((m) => m.toolUse)
        .sort((a, b) => (a.sizeBytes ?? Infinity) - (b.sizeBytes ?? Infinity) || 0)[0] ?? models[0];
    if (!first) {
      throw new Error(
        `No LLM models found at ${this.rootUrl}/api/v1/models. Download or load a model in LM Studio.`
      );
    }

    // Load it if none is currently loaded
    await this.fetchImpl(`${this.rootUrl}/api/v1/models/load`, {
      method: "POST",
      headers: this.buildHeaders(),
      body: JSON.stringify({ model: first.key }),
      signal,
    }).catch(() => undefined);

    return first.key;
  }

  private async postChat(
    body: Record<string, unknown>,
    signal?: AbortSignal
  ): Promise<Response> {
    const res = await this.fetchImpl(`${this.rootUrl}/api/v1/chat`, {
      method: "POST",
      headers: this.buildHeaders(),
      body: JSON.stringify(body),
      signal,
    });

    if (!res.ok) {
      let detail = res.statusText;
      try {
        const text = await res.text();
        if (text) detail = text.slice(0, 240);
      } catch {
        // ignore
      }
      throw new ProviderHttpError(
        res.status,
        `HTTP ${res.status} from ${this.label}: ${detail}`
      );
    }

    return res;
  }

  private async readMessage(res: Response): Promise<string> {
    const rawBody = await res.text();
    if (!rawBody.trim()) {
      throw new Error(`Empty response body from ${this.label}`);
    }
    const json = JSON.parse(rawBody) as LmStudioChatResponse;
    const msgItem = json.output?.find((o) => o.type === "message") ?? json.output?.[0];
    return msgItem?.content ?? "";
  }

  /** One non-streaming completion for the AI tools. */
  async complete(prompt: ToolPrompt, signal?: AbortSignal): Promise<string> {
    const modelId = await this.resolveModelId(signal);
    if (prompt.imageDataUrl) {
      const models = await fetchLmStudioModels(
        this.rootUrl,
        this.apiKey,
        this.fetchImpl,
        signal
      );
      if (models.find((m) => m.key === modelId)?.vision === false) {
        throw new Error(VISION_ERROR);
      }
    }

    const res = await this.postChat(
      {
        model: modelId,
        system_prompt: prompt.system,
        input: prompt.imageDataUrl
          ? [
              { type: "text", content: prompt.user },
              { type: "image", data_url: prompt.imageDataUrl },
            ]
          : prompt.user,
        stream: false,
        temperature: 0.2,
        reasoning: "off",
      },
      signal
    );
    return this.readMessage(res);
  }

  async explainInContext(
    req: ExplainRequest,
    signal?: AbortSignal,
    onStreamChunk?: (chunk: string, accumulated: string) => void
  ): Promise<ContextExplanation> {
    const modelId = await this.resolveModelId(signal);
    const messages = buildExplainMessages(req);
    const systemPrompt = messages[0].content;
    let userInput = messages[1].content;
    let lastError: unknown = null;

    for (let attempt = 0; attempt < 2; attempt++) {
      if (signal?.aborted) {
        throw new DOMException("Aborted", "AbortError");
      }

      const useStream = attempt === 0 && Boolean(onStreamChunk);
      const res = await this.postChat(
        {
          model: modelId,
          system_prompt: systemPrompt,
          input: userInput,
          stream: useStream,
          temperature: 0.2,
          reasoning: "off",
        },
        signal
      );

      let rawContent = "";
      const contentType = res.headers.get("content-type") ?? "";
      if (useStream && res.body && contentType.includes("text/event-stream")) {
        for await (const chunk of parseLmStudioSseStream(res.body, signal)) {
          rawContent += chunk;
          onStreamChunk?.(chunk, rawContent);
        }
      } else {
        rawContent = await this.readMessage(res);
        if (rawContent && onStreamChunk) {
          onStreamChunk(rawContent, rawContent);
        }
      }

      try {
        return parseAndValidateContextExplanation(rawContent, req.selection);
      } catch (err) {
        lastError = err;
        if (attempt === 0) {
          userInput = [
            userInput,
            "",
            "Previous invalid output:",
            rawContent || "{}",
            "Return ONLY one valid raw JSON object matching the required schema.",
          ].join("\n");
        }
      }
    }

    throw lastError instanceof Error
      ? lastError
      : new Error("Local model failed to produce valid JSON explanation");
  }

  async *chat(req: ChatRequest, signal?: AbortSignal): AsyncIterable<string> {
    const modelId = await this.resolveModelId(signal);
    const messages = buildChatMessages(req);
    const systemPrompt = messages[0].content;
    const conversation = messages
      .slice(1)
      .map((m) =>
        m.role === "user" ? `User: ${m.content}` : `Assistant: ${m.content}`
      )
      .join("\n\n");

    const res = await this.postChat(
      {
        model: modelId,
        system_prompt: systemPrompt,
        input: conversation,
        stream: true,
        temperature: 0.3,
        reasoning: "off",
      },
      signal
    );

    const contentType = res.headers.get("content-type") ?? "";
    if (res.body && contentType.includes("text/event-stream")) {
      for await (const chunk of parseLmStudioSseStream(res.body, signal)) {
        yield chunk;
      }
      return;
    }

    const rawBody = await res.text();
    if (!rawBody.trim()) return;
    const json = JSON.parse(rawBody) as LmStudioChatResponse;
    const msgItem = json.output?.find((o) => o.type === "message") ?? json.output?.[0];
    if (msgItem?.content) {
      yield msgItem.content;
    }
  }

  async testConnection(): Promise<{ ok: boolean; error?: string }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const models = await fetchLmStudioModels(
        this.rootUrl,
        this.apiKey,
        this.fetchImpl,
        controller.signal
      );
      if (models.length === 0) {
        return {
          ok: false,
          error: `Connected to ${this.rootUrl}/api/v1/models, but no LLM models were found.`,
        };
      }
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Connection failed",
      };
    } finally {
      clearTimeout(timer);
    }
  }
}
