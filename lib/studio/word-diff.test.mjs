import assert from "node:assert/strict";
import test from "node:test";
import { wordDiff } from "./word-diff.ts";

test("words removed and added between two expected answers, the rest kept", () => {
  assert.deepEqual(wordDiff("Prix Turing 2018", "Prix Turing 2018 et prix Princesse des Asturies"), [
    { text: "Prix Turing 2018 ", kind: "same" },
    { text: "et prix Princesse des Asturies", kind: "added" },
  ]);
  const parts = wordDiff("Le Q3571662 seul", "Le Q3571662 avec ses alias");
  assert.deepEqual(parts.filter((part) => part.kind !== "same").map((part) => [part.kind, part.text.trim()]), [["removed", "seul"], ["added", "avec ses alias"]]);
  assert.deepEqual(wordDiff("a b", "a b"), [{ text: "a b", kind: "same" }]);
});
