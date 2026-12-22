import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  buildChatMessages,
  OpenAICompatibleProvider,
  parseAndValidateContextExplanation,
} from "../electron/ai/openaiCompatibleProvider";
import { LMStudioV1Provider } from "../electron/ai/lmStudioV1Provider";
import {
  DEFAULT_LOCAL_PROVIDER,
  ProviderRegistry,
} from "../electron/ai/providerRegistry";
import type { SecretStorageBackend } from "../electron/ai/secretStore";

class MemorySecretStore implements SecretStorageBackend {
  private readonly secrets = new Map<string, string>();
  async getSecret(ref: string): Promise<string | null> {
    return this.secrets.get(ref) ?? null;
  }
  async setSecret(ref: string, value: string): Promise<void> {
    this.secrets.set(ref, value);
  }
  async deleteSecret(ref: string): Promise<void> {
    this.secrets.delete(ref);
  }
  async hasSecret(ref: string): Promise<boolean> {
    return this.secrets.has(ref);
  }
}

const tempDirs: string[] = [];
async function makeTempDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "pdf-vocab-ai-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  await Promise.all(
    tempDirs.splice(0).map((d) => fs.rm(d, { recursive: true, force: true }))
  );
});

describe("parseAndValidateContextExplanation", () => {
  it("parses valid JSON even when wrapped in markdown fences", () => {
    const raw = [
      "```json",
      JSON.stringify({
        lemma: "propagate",
        partOfSpeech: "verb",
        meaningInContext: "To spread state updates from one replica to others.",
        simpleExplanation: "It means sending updates forward across the cluster.",
        otherCommonMeanings: ["to breed plants", "to transmit waves"],
        example: "Changes propagate to followers within milliseconds.",
        translation: "ينشر / يوزّع",
      }),
      "```",
    ].join("\n");

    const parsed = parseAndValidateContextExplanation(raw, "propagate");
    expect(parsed.lemma).toBe("propagate");
    expect(parsed.translation).toBe("ينشر / يوزّع");
    expect(parsed.otherCommonMeanings).toHaveLength(2);
  });

  it("rejects JSON missing required fields", () => {
    expect(() =>
      parseAndValidateContextExplanation('{"lemma":"propagate"}', "propagate")
    ).toThrow();
  });

  it("extracts the first balanced JSON object when a model emits JSON twice", () => {
    const obj = {
      lemma: "propagate",
      partOfSpeech: "verb",
      meaningInContext: "Spread updates.",
      simpleExplanation: "Send updates forward.",
      otherCommonMeanings: [],
      example: "Updates propagate.",
      translation: "ينشر",
    };
    const raw = `${JSON.stringify(obj)}\`\`\`json\n${JSON.stringify(obj)}\n\`\`\``;
    const parsed = parseAndValidateContextExplanation(raw, "propagate");
    expect(parsed.lemma).toBe("propagate");
    expect(parsed.translation).toBe("ينشر");
  });

  it("skips prose brace placeholders and finds the valid JSON object", () => {
    const raw =
      'I will match {lemma, partOfSpeech}. Here is the result: {"lemma":"only","partOfSpeech":"adverb","meaningInContext":"Exclusively in this context.","simpleExplanation":"Nothing else.","otherCommonMeanings":[],"example":"Only here.","translation":"فقط"}';
    const parsed = parseAndValidateContextExplanation(raw, "only");
    expect(parsed.lemma).toBe("only");
    expect(parsed.translation).toBe("فقط");
  });

  it("gives a clear error on empty output instead of Unexpected end of JSON input", () => {
    expect(() => parseAndValidateContextExplanation("", "only")).toThrow(
      "Model returned an empty response."
    );
  });
});

describe("OpenAICompatibleProvider", () => {
  it("retries once when the model returns malformed JSON", async () => {
    let calls = 0;
    const mockFetch: typeof fetch = async () => {
      calls++;
      const content =
        calls === 1
          ? "Not valid JSON at all!"
          : JSON.stringify({
              lemma: "quorum",
              partOfSpeech: "noun",
              meaningInContext: "Minimum nodes needed to agree on a write.",
              simpleExplanation: "The smallest majority needed for a decision.",
              otherCommonMeanings: ["minimum members present at a meeting"],
              example: "A quorum of 3 out of 5 nodes must acknowledge.",
              translation: "نصاب قانوني",
            });

      return new Response(
        JSON.stringify({ choices: [{ message: { content } }] }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    };

    const provider = new OpenAICompatibleProvider(
      {
        id: "p1",
        label: "Ollama",
        type: "openai-compatible",
        kind: "local",
        baseUrl: "http://localhost:11434/v1",
        model: "llama3.1:8b",
      },
      undefined,
      mockFetch
    );

    const res = await provider.explainInContext({
      selection: "quorum",
      sentence: "Writes require a quorum of replicas.",
      paragraph: "Writes require a quorum of replicas to tolerate failures.",
      pageNumber: 12,
      documentTitle: "ddia.pdf",
      targetLanguage: "ar",
    });

    expect(calls).toBe(2);
    expect(res.lemma).toBe("quorum");
    expect(res.translation).toBe("نصاب قانوني");
  });
});

describe("ProviderRegistry", () => {
  it("falls back on HTTP 429, caches by lemma + sentence, and never writes keys to config JSON", async () => {
    const dir = await makeTempDir();
    const secretStore = new MemorySecretStore();
    let fetchCalls = 0;

    const mockFetch: typeof fetch = async (input) => {
      fetchCalls++;
      const url = String(input);
      if (url.includes("localhost:11434")) {
        return new Response("Rate limit exceeded", { status: 429 });
      }
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  lemma: "propagate",
                  partOfSpeech: "verb",
                  meaningInContext: "Spread updates across cluster nodes.",
                  simpleExplanation: "Send changes onward through the system.",
                  otherCommonMeanings: [],
                  example: "Mutations propagate asynchronously.",
                  translation: "ينتشر",
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    };

    const registry = new ProviderRegistry(dir, secretStore, mockFetch, {
      seedDefaultLocal: false,
    });
    await registry.saveProvider({
      id: "local-1",
      label: "Local Ollama",
      kind: "local",
      baseUrl: "http://localhost:11434/v1",
      model: "llama3",
    });
    const afterCloud = await registry.saveProvider({
      id: "cloud-1",
      label: "Gemini",
      kind: "cloud",
      baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
      model: "gemini-2.5-flash",
      apiKey: "super-secret-api-key",
    });

    expect(afterCloud.providers.find((p) => p.id === "cloud-1")?.hasApiKey).toBe(true);
    const rawConfig = await fs.readFile(path.join(dir, "ai-providers.json"), "utf8");
    expect(rawConfig).not.toContain("super-secret-api-key");

    const req = {
      selection: "propagating",
      sentence: "Changes are propagating across replicas.",
      paragraph: "Changes are propagating across replicas in the background.",
      pageNumber: 5,
      documentTitle: "book.pdf",
      targetLanguage: "ar",
    };

    const first = await registry.explainInContext(req, "propagate");
    expect(first.fallbackUsed).toBe(true);
    expect(first.providerLabel).toBe("Gemini");
    expect(first.fromCache).toBe(false);
    expect(fetchCalls).toBe(2);

    // Second call hits cache without hitting network
    const second = await registry.explainInContext(req, "propagate");
    expect(second.fromCache).toBe(true);
    expect(fetchCalls).toBe(2);
  });

  it("seeds default local LM Studio provider at http://127.0.0.1:1234 and talks to /api/v1/models + /api/v1/chat", async () => {
    const dir = await makeTempDir();
    const secretStore = new MemorySecretStore();

    const seenUrls: string[] = [];
    const mockFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      seenUrls.push(url);
      if (url === "http://127.0.0.1:1234/api/v1/models") {
        return new Response(
          JSON.stringify({
            models: [
              {
                type: "llm",
                key: "google/gemma-4-e4b",
                display_name: "Gemma 4 E4B",
                loaded_instances: [{ id: "google/gemma-4-e4b" }],
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }

      if (url === "http://127.0.0.1:1234/api/v1/chat") {
        const body = JSON.parse(String(init?.body || "{}"));
        expect(body.model).toBe("google/gemma-4-e4b");
        return new Response(
          JSON.stringify({
            output: [
              {
                type: "message",
                content: JSON.stringify({
                  lemma: "quorum",
                  partOfSpeech: "noun",
                  meaningInContext: "Minimum agreeing nodes.",
                  simpleExplanation: "A majority needed to proceed.",
                  otherCommonMeanings: [],
                  example: "A quorum must respond.",
                  translation: "نصاب",
                }),
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }

      throw new Error(`Unexpected URL: ${url}`);
    };

    const registry = new ProviderRegistry(dir, secretStore, mockFetch);
    const snap = await registry.getSnapshot();
    expect(snap.settings.activeProviderId).toBe(DEFAULT_LOCAL_PROVIDER.id);
    expect(snap.providers[0]?.baseUrl).toBe("http://127.0.0.1:1234");
    expect(snap.providers[0]?.type).toBe("lm-studio-v1");

    const res = await registry.explainInContext(
      {
        selection: "quorum",
        sentence: "Consensus requires a quorum.",
        paragraph: "Consensus requires a quorum of replicas.",
        pageNumber: 2,
        documentTitle: "ddia.pdf",
        targetLanguage: "ar",
      },
      "quorum"
    );

    expect(res.providerLabel).toBe("Local LM Studio");
    expect(res.explanation.translation).toBe("نصاب");
    expect(seenUrls).toEqual([
      "http://127.0.0.1:1234/api/v1/models",
      "http://127.0.0.1:1234/api/v1/chat",
    ]);

    // Also verify LMStudioV1Provider streaming parser
    const directProvider = new LMStudioV1Provider(DEFAULT_LOCAL_PROVIDER, undefined, async (u) => {
      if (String(u).endsWith("/api/v1/models")) {
        return new Response(
          JSON.stringify({ models: [{ type: "llm", key: "google/gemma-4-e4b", loaded_instances: [{ id: "google/gemma-4-e4b" }] }] }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      const sse = [
        'event: message.delta\ndata: {"type":"message.delta","content":"Hello "}\n\n',
        'event: message.delta\ndata: {"type":"message.delta","content":"world"}\n\n',
        'event: chat.end\ndata: {"type":"chat.end"}\n\n',
      ].join("");
      return new Response(sse, { status: 200, headers: { "content-type": "text/event-stream" } });
    });

    let streamed = "";
    for await (const chunk of directProvider.chat({
      messages: [{ role: "user", content: "Hi" }],
      pageContext: "[Page 1]\nHello",
    })) {
      streamed += chunk;
    }
    expect(streamed).toBe("Hello world");
  });

  it("migrates legacy http://127.0.0.1:1234 openai-compatible entries to lm-studio-v1 on load", async () => {
    const dir = await makeTempDir();
    const secretStore = new MemorySecretStore();
    await fs.writeFile(
      path.join(dir, "ai-providers.json"),
      JSON.stringify({
        settings: {
          targetLanguage: "ar",
          activeProviderId: "legacy-1",
          fallbackOrder: ["legacy-1"],
        },
        providers: [
          {
            id: "legacy-1",
            label: "Local LM Studio",
            type: "openai-compatible",
            kind: "local",
            baseUrl: "http://127.0.0.1:1234",
            model: "auto",
          },
        ],
      }),
      "utf8"
    );

    const registry = new ProviderRegistry(dir, secretStore, fetch, {
      seedDefaultLocal: false,
    });
    const snap = await registry.getSnapshot();
    expect(snap.providers[0]?.type).toBe("lm-studio-v1");
  });
});

describe("ProviderRegistry saving", () => {
  it("still saves after one failed write", async () => {
    const dir = path.join(await makeTempDir(), "data");
    const registry = new ProviderRegistry(dir, new MemorySecretStore(), fetch, {
      seedDefaultLocal: false,
    });
    await fs.writeFile(dir, "a file where the folder should be");
    await expect(registry.setTargetLanguage("fr")).rejects.toThrow();
    await fs.rm(dir);
    await registry.setTargetLanguage("de");
    expect(await fs.readFile(path.join(dir, "ai-providers.json"), "utf8")).toContain('"de"');
  });
});

describe("ProviderRegistry.runTool privacy", () => {
  it("never falls back from a local model to a cloud one with a page picture", async () => {
    const dir = await makeTempDir();
    const hosts: string[] = [];
    const mockFetch: typeof fetch = async (input) => {
      hosts.push(new URL(String(input)).host);
      return new Response("model cannot read images", { status: 400 });
    };
    const registry = new ProviderRegistry(dir, new MemorySecretStore(), mockFetch, {
      seedDefaultLocal: false,
    });
    await registry.saveProvider({
      id: "local-1",
      label: "Local",
      kind: "local",
      baseUrl: "http://localhost:11434/v1",
      model: "llama3",
    });
    await registry.saveProvider({
      id: "cloud-1",
      label: "Cloud",
      kind: "cloud",
      baseUrl: "https://cloud.example/v1",
      model: "vision",
    });
    await registry.setActiveProvider("local-1");

    await expect(
      registry.runTool({
        tool: "explain-figure",
        pageContext: "Figure 1",
        pageNumber: 1,
        imageDataUrl: "data:image/png;base64,iVBORw0KGgo=",
        targetLanguage: "ar",
      })
    ).rejects.toThrow();
    expect(hosts).not.toContain("cloud.example");
    expect(hosts).toContain("localhost:11434");
  });
});

describe("hint first", () => {
  const chat = { messages: [{ role: "user" as const, content: "Why?" }], pageContext: "p" };
  const system = (hintFirst?: boolean) => buildChatMessages({ ...chat, hintFirst })[0].content;

  it("replaces the summary rule only when it is on", () => {
    expect(system(true)).toContain("HINT FIRST");
    expect(system(true)).not.toContain("one-line summary");
    expect(system()).toContain("one-line summary");
    expect(system()).not.toContain("HINT FIRST");
  });
});
