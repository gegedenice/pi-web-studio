import assert from "node:assert/strict";
import test from "node:test";
import { checkMermaidBlocks, mermaidBlocks, mermaidLines } from "./mermaid-check.ts";

test("spec S3: each mermaid block of an answer is parsed, a mindmap and a flowchart render, a broken one says why", { timeout: 60_000 }, async () => {
  const answer = [
    "Voici la carte :",
    "```mermaid\nmindmap\n  root((Protocole))\n    Question\n    Sources\n```",
    "et le flux :",
    "```mermaid\nflowchart TD\n  A-->B\n```",
    "```mermaid\nflowchart TD\n  A-->\n```",
    "```js\nnot mermaid\n```",
  ].join("\n");
  const blocks = mermaidBlocks(answer);
  assert.equal(blocks.length, 3);
  const checks = await checkMermaidBlocks(blocks);
  assert.deepEqual(checks.map((check) => check.status), ["rendu", "rendu", "erreur"]);
  assert.match(checks[2].error, /^Parse error on line 3/);
  assert.deepEqual(mermaidLines(checks).slice(0, 2), ["1. mermaid : rendu", "2. mermaid : rendu"]);
  assert.match(mermaidLines(checks)[2], /^3\. mermaid : erreur \(Parse error on line 3/);
  assert.deepEqual(await checkMermaidBlocks([]), []);
});
