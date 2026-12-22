import { describe, expect, it } from "vitest";
import { rankWords } from "../src/chapterWords";
import { findOnPage, findPattern } from "../src/pdf/find";
import { checkPages } from "../src/pdf/viewerUtils";

const rank = async (text: string, hidden: string[] = []) =>
  (await rankWords([{ page: 7, text }], new Set(hidden))).map((w) => `${w.word} ${w.count}`);

describe("rankWords", () => {
  it("counts forms of one word together and keeps the first sentence", async () => {
    const [top] = await rankWords(
      [
        { page: 7, text: "Nothing here. The replicas lag behind." },
        { page: 8, text: "One replica fails, and a rep-\nlica returns." },
      ],
      new Set()
    );
    expect(top).toMatchObject({
      word: "replica",
      form: "replicas",
      count: 3,
      page: 7,
      sentence: "The replicas lag behind.",
    });
  });

  it("leaves out common, saved, single, capitalised and code words", async () => {
    expect(await rank("The system works. The system works. A quorum. A quorum.")).toEqual(["quorum 2"]);
    expect(await rank("A quorum. A quorum. A shard. A shard.", ["shard"])).toEqual(["quorum 2"]);
    expect(await rank("A quorum votes once.")).not.toContain("quorum 1");
    expect(await rank("Kleppmann wrote. Kleppmann said. my_shard my_shard sha256 sha256 fooBar fooBar")).toEqual([]);
    expect(await rank("")).toEqual([]);
  });

  it("never gives more than 10", async () => {
    const odd = "abacus basalt cobalt dahlia easel falcon gazelle hamlet iguana jaguar kestrel lagoon";
    expect(await rank(`${odd}. ${odd}.`)).toHaveLength(10);
  });
});

describe("find in the book", () => {
  it("matches any case and across lines, and treats the text literally", () => {
    const hit = findOnPage("We use Write-ahead\nlogs. A write-ahead log is C++ (fast).", findPattern("write-ahead log")!);
    expect(hit).toEqual({ snippet: "We use Write-ahead logs. A write-ahead log is C++ (fast).", count: 2 });
    expect(findOnPage("C++ (fast)", findPattern("c++ (")!)?.count).toBe(1);
    expect(findOnPage("nothing", findPattern("log")!)).toBeNull();
    expect(findPattern(" a ")).toBeNull();
  });
});

describe("checkPages", () => {
  it("spreads different pages over a chapter", () => {
    expect(checkPages({ start: 10, end: 11 }, 5)).toEqual([10, 11]);
    expect(checkPages({ start: 1, end: 50 }, 5)).toEqual([6, 16, 26, 36, 46]);
    expect(checkPages({ start: 1, end: 50 }, 0)).toEqual([]);
  });
});
