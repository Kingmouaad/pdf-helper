import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { MarkdownContent } from "../src/components/MarkdownContent";

const html = (text: string) => renderToStaticMarkup(createElement(MarkdownContent, { text }));

// Each of these once looped for ever and froze the window.
it("renders every cut-off point of a streamed answer", () => {
  const answer = "Intro\n\n## Topic\n- one\n1. two\n> quote\n| a | b |\n| --- | --- |\n| 1 | 2 |\n```c++\nint x;\n```\nEnd";
  for (let end = 1; end <= answer.length; end++) expect(html(answer.slice(0, end))).toContain("In".slice(0, end));
  expect(html(answer)).toContain("<code>int x;</code>");
});
