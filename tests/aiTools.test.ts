import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildToolPrompt,
  parseToolResult,
  runToolWithProvider,
  validateToolRequest,
} from "../electron/ai/aiTools";
import { LMStudioV1Provider } from "../electron/ai/lmStudioV1Provider";
import {
  OpenAICompatibleProvider,
  VISION_ERROR,
} from "../electron/ai/openaiCompatibleProvider";
import { DEFAULT_LOCAL_PROVIDER, ProviderRegistry } from "../electron/ai/providerRegistry";
import type { AIToolName, AIToolRequest, ProviderConfig } from "../src/shared/types";

const IMAGE = "data:image/png;base64,iVBORw0KGgo=";

function request(tool: AIToolName, patch: Partial<AIToolRequest> = {}): AIToolRequest {
  return {
    tool,
    pageContext: "Replicas must agree before a write commits.",
    pageNumber: 3,
    targetLanguage: "ar",
    ...(tool === "explain-figure" ? { imageDataUrl: IMAGE } : {}),
    ...patch,
  };
}

const quiz = {
  question: "What must happen before a commit?",
  options: ["Agreement", "A restart", "Nothing"],
  correctIndex: 0,
  explanation: "Replicas must agree.",
};

const cloud: ProviderConfig = {
  id: "c",
  label: "Cloud",
  type: "openai-compatible",
  kind: "cloud",
  baseUrl: "https://example.test/v1",
  model: "m",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });
const completion = (content: unknown) =>
  json({ choices: [{ message: { content: JSON.stringify(content) } }] });

describe("request validation", () => {
  it("rejects unknown tools, missing or non-image pictures and huge pictures", () => {
    expect(() => validateToolRequest(request("toString" as AIToolName))).toThrow("Unknown");
    expect(() => validateToolRequest(request("explain-figure", { imageDataUrl: undefined }))).toThrow();
    expect(() =>
      validateToolRequest(request("explain-figure", { imageDataUrl: "https://x/y.png" }))
    ).toThrow();
    expect(() =>
      validateToolRequest(request("explain-figure", { imageDataUrl: IMAGE + "A".repeat(9_000_000) }))
    ).toThrow("too large");
    expect(() => validateToolRequest(request("quiz", { pageContext: " " }))).toThrow("no text");
  });

  it("drops the picture for text tools and puts the selection and language in the prompt", () => {
    const req = validateToolRequest(request("simplify", { imageDataUrl: IMAGE, selection: " a quorum " }));
    const prompt = buildToolPrompt(req);
    expect(prompt.imageDataUrl).toBeUndefined();
    expect(prompt.user).toContain('Selected text: "a quorum"');
    expect(prompt.system).toContain("Arabic (ar)");
  });
});

describe("result parsing", () => {
  const parse = (tool: AIToolName, data: unknown) =>
    parseToolResult(request(tool), JSON.stringify(data));

  it("parses all four shapes", () => {
    expect(parse("quiz", quiz)).toEqual({ tool: "quiz", ...quiz });
    expect(
      parseToolResult(
        request("simplify", { selection: "the real selection" }),
        '```json\n{"original":"model copy","plain":"Easy.","translation":"سهل"}\n```'
      )
    ).toMatchObject({ original: "the real selection", plain: "Easy." });
    expect(
      parse("explain-figure", {
        summary: "A diagram.",
        points: ["One"],
        translation: "رسم",
        terms: [{ term: "node", translation: "عقدة" }],
      })
    ).toMatchObject({ tool: "explain-figure", terms: [{ term: "node" }] });
    expect(
      parse("draw", {
        title: "Commit",
        steps: [{ label: "Send", ok: "yes" }, { label: "Vote", note: "majority" }, { label: "Commit", ok: true }],
      })
    ).toEqual({
      tool: "draw",
      title: "Commit",
      steps: [{ label: "Send" }, { label: "Vote", note: "majority" }, { label: "Commit", ok: true }],
    });
  });

  it("rejects wrong lengths, types and out-of-range answers", () => {
    expect(() => parse("quiz", { ...quiz, correctIndex: 3 })).toThrow("out of range");
    expect(() => parse("quiz", { ...quiz, correctIndex: "0" })).toThrow();
    expect(() => parse("quiz", { ...quiz, options: ["a", "b"] })).toThrow();
    expect(() => parse("quiz", { ...quiz, options: ["a", "b", 3] })).toThrow();
    expect(() => parse("draw", { title: "t", steps: [{ label: "a" }] })).toThrow("3 to 7");
    expect(() => parseToolResult(request("quiz"), "no json here")).toThrow("JSON");
  });
});

describe("providers", () => {
  it("sends the picture as image_url and retries once on bad output", async () => {
    const bodies: any[] = [];
    const provider = new OpenAICompatibleProvider(cloud, undefined, async (_u, init) => {
      bodies.push(JSON.parse(String(init?.body)));
      return completion(
        bodies.length === 1
          ? { summary: "" }
          : { summary: "s", points: ["p"], translation: "t", terms: [] }
      );
    });
    const result = await runToolWithProvider(provider, request("explain-figure"));
    expect(result.tool).toBe("explain-figure");
    expect(bodies).toHaveLength(2);
    expect(bodies[0].messages[1].content[1]).toEqual({ type: "image_url", image_url: { url: IMAGE } });
  });

  it("names the problem when a model cannot read pictures", async () => {
    const rejecting = new OpenAICompatibleProvider(cloud, undefined, async () =>
      json({ error: "this model does not support image input" }, 400)
    );
    await expect(runToolWithProvider(rejecting, request("explain-figure"))).rejects.toThrow(VISION_ERROR);

    const blind = new OpenAICompatibleProvider(cloud, undefined, async () =>
      completion({ cannotSeeImage: true })
    );
    await expect(runToolWithProvider(blind, request("explain-figure"))).rejects.toThrow(VISION_ERROR);
  });

  const lmStudio = (vision: boolean, bodies: any[]): typeof fetch => async (url, init) => {
    if (String(url).endsWith("/api/v1/models")) {
      return json({
        models: [{ type: "llm", key: "m", loaded_instances: [{}], capabilities: { vision } }],
      });
    }
    bodies.push(JSON.parse(String(init?.body)));
    return json({
      output: [
        {
          type: "message",
          content: JSON.stringify({ summary: "s", points: ["p"], translation: "t", terms: [] }),
        },
      ],
    });
  };

  it("uses LM Studio's image input item, and skips the call for text-only models", async () => {
    const bodies: any[] = [];
    const seeing = new LMStudioV1Provider(DEFAULT_LOCAL_PROVIDER, undefined, lmStudio(true, bodies));
    await runToolWithProvider(seeing, request("explain-figure"));
    expect(bodies[0].input[0].type).toBe("text");
    expect(bodies[0].input[1]).toEqual({ type: "image", data_url: IMAGE });

    const textOnly = new LMStudioV1Provider(DEFAULT_LOCAL_PROVIDER, undefined, lmStudio(false, bodies));
    await expect(runToolWithProvider(textOnly, request("explain-figure"))).rejects.toThrow(VISION_ERROR);
    expect(bodies).toHaveLength(1);
  });

  it("falls back to the next provider and reports it", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "pdf-vocab-tools-"));
    try {
      const registry = new ProviderRegistry(
        dir,
        {
          getSecret: async () => null,
          setSecret: async () => {},
          deleteSecret: async () => {},
          hasSecret: async () => false,
        },
        async (url) =>
          String(url).includes("first") ? json({}, 429) : completion(quiz),
        { seedDefaultLocal: false }
      );
      await registry.saveProvider({ ...cloud, id: "a", baseUrl: "https://first.test/v1" });
      await registry.saveProvider({ ...cloud, id: "b", label: "Second" });

      const res = await registry.runTool(request("quiz"));
      expect(res).toMatchObject({ providerLabel: "Second", fallbackUsed: true, result: { tool: "quiz" } });
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
});

describe("sentence practice", () => {
  const req = request("sentence", { word: "quorum", selection: "We need a quorums." });

  it("needs a word and a sentence, and puts both in the prompt", () => {
    expect(() => validateToolRequest({ ...req, word: " " })).toThrow("sentence");
    expect(() => validateToolRequest({ ...req, selection: undefined })).toThrow("sentence");
    const { user } = buildToolPrompt(validateToolRequest(req));
    expect(user).toContain('Word to practise: "quorum"');
    expect(user).toContain('Learner\'s sentence: "We need a quorums."');
  });

  it("checks the answer's shape", () => {
    const good = { correct: false, corrected: "We need a quorum.", explanation: "Use the singular." };
    expect(parseToolResult(req, JSON.stringify(good))).toEqual({ tool: "sentence", ...good });
    expect(() => parseToolResult(req, JSON.stringify({ ...good, correct: "no" }))).toThrow();
  });
});
