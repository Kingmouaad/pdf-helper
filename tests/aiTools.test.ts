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
import { layoutCycle, layoutFlow, type Layout } from "../src/components/ai/layout";
import { resultToText } from "../src/components/ai/text";
import type { AIToolName, AIToolRequest, AIToolResult, ProviderConfig } from "../src/shared/types";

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
  quote: "replicas must  agree before a \u201cwrite\u201d com-\nmits.",
  idea: "Replicas agree first, because a write must not be lost.",
  question: "What must happen before a commit?",
  answer: { text: "Agreement", why: "Replicas must agree." },
  wrong: [
    { text: "A restart", why: "A restart changes nothing." },
    { text: "Nothing", why: "Something is needed: agreement." },
    { text: "A backup", why: "A backup comes later." },
  ],
};
/** Leaves the options in the order the model wrote them, right one first. */
const noShuffle = () => 0.999;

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
    expect(prompt.user).toContain("Arabic (ar)");
  });

  it("limits the earlier questions and keeps them, and Arabic, out of other prompts", () => {
    const asked = [...Array.from({ length: 12 }, (_, i) => `Q${i} ${"x".repeat(500)}`), 5, " "] as string[];
    const req = validateToolRequest(request("quiz", { asked, harder: "yes" as unknown as boolean }));
    expect(req.asked).toHaveLength(10);
    expect(req.asked?.[9]).toMatch(/^Q11 x+$/);
    expect(req.asked?.[9]).toHaveLength(300);
    expect(req).not.toHaveProperty("harder");
    expect(buildToolPrompt(req).user).toContain("Already asked");
    expect(buildToolPrompt(req).user).not.toContain("Arabic");
    expect(buildToolPrompt({ ...req, harder: true }).user).toContain("harder");
    expect(validateToolRequest(request("draw", { asked, harder: true }))).not.toHaveProperty("asked");
    expect(validateToolRequest(request("quiz", { asked: "x" as unknown as string[] }))).not.toHaveProperty("asked");
  });
});

describe("result parsing", () => {
  const parse = (tool: AIToolName, data: unknown, patch: Partial<AIToolRequest> = {}) =>
    parseToolResult(request(tool, patch), JSON.stringify(data), noShuffle);

  it("parses all four shapes", () => {
    expect(parse("quiz", quiz)).toEqual({
      tool: "quiz",
      question: quiz.question,
      options: ["Agreement", "A restart", "Nothing", "A backup"],
      correctIndex: 0,
      explanation: "Replicas must agree.",
      // The second reason named the right option, so it is not shown.
      feedback: ["", "A restart changes nothing.", "", "A backup comes later."],
      quote: quiz.quote,
    });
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
      parse("draw", { shape: "list", title: "Risks", items: [{ label: "Crash", note: " " }, { label: "Delay", note: "slow" }] })
    ).toEqual({
      tool: "draw",
      title: "Risks",
      shape: "list",
      items: [{ label: "Crash" }, { label: "Delay", note: "slow" }],
    });
  });

  it("shuffles the options and keeps the right one and the feedback in step", () => {
    const places = new Set<number>();
    for (const n of [0, 0.3, 0.6, 0.999]) {
      const r = parseToolResult(request("quiz"), JSON.stringify(quiz), () => n);
      if (r.tool !== "quiz") throw new Error("not a quiz");
      expect([...r.options].sort()).toEqual(["A backup", "A restart", "Agreement", "Nothing"]);
      expect(r.options[r.correctIndex]).toBe("Agreement");
      expect(r.feedback?.[r.options.indexOf("A backup")]).toBe("A backup comes later.");
      places.add(r.correctIndex);
    }
    expect(places.size).toBeGreaterThan(1);
  });

  it("rejects quizzes with wrong lengths, Arabic text, repeats and options about options", () => {
    const [one, two, three] = quiz.wrong;
    expect(() => parse("quiz", { ...quiz, wrong: [one, two] })).toThrow("3 to 3");
    expect(() => parse("quiz", { ...quiz, wrong: [one, two, { text: 3, why: "x" }] })).toThrow();
    expect(() => parse("quiz", { ...quiz, wrong: [one, one, three] })).toThrow("different");
    expect(() => parse("quiz", { ...quiz, wrong: [one, two, { text: "All of the above", why: "x" }] })).toThrow("other options");
    expect(() => parse("quiz", { ...quiz, question: "ماذا يحدث قبل commit؟" })).toThrow("English");
    expect(() => parse("quiz", { ...quiz, answer: { text: "اتفاق", why: "x" } })).toThrow("English");
    expect(() => parse("quiz", quiz, { asked: ["what must happen before a commit"] })).not.toThrow();
    expect(() => parse("quiz", quiz, { asked: ["What must happen  before a commit?"] })).toThrow("already asked");
    expect(() => parseToolResult(request("quiz"), "no json here")).toThrow("JSON");
  });

  it("drops a quote the page does not contain", () => {
    expect(parse("quiz", { ...quiz, quote: "Replicas never have to agree." })).not.toHaveProperty("quote");
    expect(parse("quiz", { ...quiz, quote: "agree" })).not.toHaveProperty("quote"); // proves nothing
  });

  it("adds closing brackets the model forgot, but not the rest of a cut answer", () => {
    const list = '{"shape":"list","title":"T","items":[{"label":"a ] b"},{"label":"c"}';
    expect(parseToolResult(request("draw"), "```json\n" + list + "\n```")).toMatchObject({
      items: [{ label: "a ] b" }, { label: "c" }],
    });
    expect(() => parseToolResult(request("draw"), '{"shape":"list","title":"T","items":[{"label":"a"},{"la')).toThrow();
  });
});

describe("diagrams", () => {
  const draw = (data: object) =>
    parseToolResult(request("draw"), JSON.stringify({ title: "T", ...data })) as Extract<AIToolResult, { tool: "draw" }>;
  const flow = (...nodes: object[]) => draw({ shape: "flow", nodes });
  const pairs = (d: ReturnType<typeof draw>) =>
    d.shape === "flow" ? d.edges.map((e) => `${e.from}${e.to}${e.label ?? ""}`) : [];
  const ask = { id: "b", label: "Room?", next: [{ to: "c", when: "yes" }, { to: "d", when: "no" }] };

  it("follows the written order where next is left out, except after a branch", () => {
    const d = flow({ id: "a", label: "Find" }, ask, { id: "c", label: "Add", end: "success" }, { id: "d", label: "Split", next: [{ to: "a" }] });
    expect(pairs(d)).toEqual(["ab", "bcyes", "bdno", "da"]);
    // A loop back to b does not stop a from leading to it.
    expect(pairs(flow({ id: "a", label: "Find" }, ask, { id: "c", label: "Add" }, { id: "d", label: "Split", next: [{ to: "b" }] }))).toEqual(["ab", "bcyes", "bdno", "db"]);
    // "ok" only where the flow ends.
    expect(d).toMatchObject({ nodes: [{ id: "a" }, { id: "b" }, { id: "c", ok: true }, { id: "d" }] });
    expect(flow({ id: "a", label: "A", end: "success", next: [{ to: "b" }] }, { id: "b", label: "B" }, { id: "c", label: "C" })).toMatchObject({
      nodes: [{ id: "a", label: "A" }, {}, {}],
    });
  });

  it("rejects broken arrows with a message the model can act on", () => {
    const [a, c, d] = ["a", "c", "d"].map((id) => ({ id, label: id }));
    expect(() => flow({ ...a, next: [{ to: "z" }] }, c, d)).toThrow('no node has that id');
    expect(() => flow({ ...a, next: [{ to: "a" }] }, c, d)).toThrow("itself");
    expect(() => flow(a, { ...c, id: "a" }, d)).toThrow("same id");
    expect(() => flow({ ...a, next: [] }, c, d)).toThrow('never reaches "c"');
    expect(() => flow(a, { ...ask, next: [{ to: "c" }, { to: "d" }] }, c, d)).toThrow('needs a "when"');
    expect(() => flow(a, { ...ask, next: undefined }, c)).toThrow("is a question");
    expect(() => flow(a, c)).toThrow("3 to 10");
  });

  it("checks the other shapes", () => {
    const columns = { a: "LSM", b: "B-tree" };
    expect(draw({ shape: "compare", columns, rows: [{ label: "Writes", b: "slow", a: "fast" }] })).toMatchObject({
      columns: ["LSM", "B-tree"],
      rows: [{ label: "Writes", cells: ["fast", "slow"] }],
    });
    expect(() => draw({ shape: "compare", columns, rows: [{ label: "Writes", a: "fast" }] })).toThrow("rows.b");
    expect(draw({ shape: "tree", branches: [{ label: "x" }, { label: "y", children: [{ label: "z" }] }] })).toMatchObject({
      branches: [{ label: "x", children: [] }, { label: "y", children: [{ label: "z" }] }],
    });
    expect(() => draw({ shape: "cycle", items: [{ label: "x" }, { label: "y" }] })).toThrow("3 to 6");
    expect(() => draw({ shape: "list", items: [{ label: "خطأ" }, { label: "y" }] })).toThrow("English");
    expect(() => draw({ shape: "steps", steps: [] })).toThrow('"shape" must be');
  });

  const ids = ["a", "b", "c", "d", "e"];
  const edges = ["ab", "bc", "bd", "ce", "de", "db", "be", "ea"].map((e) => ({ from: e[0], to: e[1], label: "x" }));
  /** No box touches another one, and no line runs through a box. */
  const check = ({ boxes, routes, width, height }: Layout) => {
    for (const b of boxes) {
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x + b.w).toBeLessThanOrEqual(width);
      expect(b.y + b.h).toBeLessThanOrEqual(height);
      for (const o of boxes) {
        expect(o === b || b.x + b.w <= o.x || o.x + o.w <= b.x || b.y + b.h <= o.y || o.y + o.h <= b.y).toBe(true);
      }
    }
    for (const points of routes) {
      for (const [px, py] of points) {
        expect(px >= 0 && px <= width && py >= 0 && py <= height).toBe(true);
      }
      for (let i = 1; i < points.length; i++) {
        const [[x1, y1], [x2, y2]] = [points[i - 1], points[i]];
        for (const b of boxes) {
          const beside = Math.max(x1, x2) <= b.x || Math.min(x1, x2) >= b.x + b.w;
          expect(beside || Math.max(y1, y2) <= b.y || Math.min(y1, y2) >= b.y + b.h).toBe(true);
        }
      }
    }
  };

  it("lays out branches, merges, skips and loops without overlaps", () => {
    for (const width of [300, 412, 900]) check(layoutFlow(ids, edges, width, [40, 90, 60, 30, 50]));
    const wide = layoutFlow(["a", ...ids.map((i) => i + 1)], ids.map((i) => ({ from: "a", to: i + 1 })), 300, [40, 40, 40, 40, 40, 40]);
    expect(wide.width).toBeGreaterThan(300); // it scrolls instead of squeezing five boxes
    check(wide);
    const { boxes } = layoutFlow(ids, edges, 412, [40, 90, 60, 30, 50]);
    expect(boxes[2].y).toBe(boxes[3].y); // both answers of b stand side by side
  });

  it("lays out cycles of every size without overlaps", () => {
    for (const n of [3, 4, 5, 6]) {
      const layout = layoutCycle(n, 412, [40, 90, 60, 30, 50, 70].slice(0, n));
      check(layout);
      expect(layout.routes).toHaveLength(n);
    }
  });

  it("puts every shape in words", () => {
    const d = flow({ id: "a", label: "Find" }, ask, { id: "c", label: "Add", end: "success" }, { id: "d", label: "Split", next: [{ to: "a" }] });
    expect(resultToText(d)).toBe(
      "T\nFind; then Room?\nRoom?; if yes, go to Add; if no, go to Split\nAdd; this is a success\nSplit; then Find"
    );
    const item = { label: "x", note: "n" };
    expect(resultToText({ tool: "draw", title: "T", shape: "cycle", items: [item] })).toContain("starts again with x");
    expect(resultToText({ tool: "draw", title: "T", shape: "list", items: [item] })).toBe("T\nx, n");
    expect(resultToText({ tool: "draw", title: "T", shape: "tree", branches: [{ ...item, children: [item] }] })).toBe("T\nx, n. It has: x, n");
    expect(resultToText({ tool: "draw", title: "T", shape: "compare", columns: ["A", "B"], rows: [{ label: "Speed", cells: ["1", "2"] }] })).toBe("T\nSpeed: A, 1; B, 2");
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

  it("loads the smallest chat model when none is loaded, never a speech model", async () => {
    const used = async (models: object[]) => {
      let model = "";
      const provider = new LMStudioV1Provider({ ...DEFAULT_LOCAL_PROVIDER, model: "auto" }, undefined, async (url, init) => {
        if (String(url).endsWith("/api/v1/models")) return json({ models });
        model = JSON.parse(String(init?.body)).model;
        return json({ output: [{ type: "message", content: "{}" }] });
      });
      await provider.complete({ system: "s", user: "u" });
      return model;
    };
    const speech = { type: "llm", key: "voice", size_bytes: 31e6, capabilities: { trained_for_tool_use: false } };
    const chat = (key: string, size_bytes: number) => ({
      type: "llm", key, size_bytes, capabilities: { trained_for_tool_use: true },
    });
    expect(await used([speech, chat("big", 7e9), chat("small", 6e9)])).toBe("small");
    expect(await used([speech, { type: "llm", key: "old" }])).toBe("voice"); // nothing better is known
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
