import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { loadStudio, setupStudioEnv } from "./studio-test-env.mjs";

const [store] = await loadStudio("user-contexts");

test("« Mon contexte » is kept per person, cleaned, in a private file outside the packs", async (t) => {
  const { base } = setupStudioEnv(t);
  assert.deepEqual(store.readUserContext("alice"), { context: {}, updatedAt: null });
  const saved = await store.saveUserContext("alice", { niveau: "doctorant", discipline: "<b>histoire</b>", langues: ["français"], pirate: "x" });
  assert.deepEqual(saved.context, { niveau: "doctorant", discipline: "bhistoire/b", langues: ["français"] });
  await store.saveUserContext("bob", { niveau: "master" });
  assert.equal(store.readUserContext("alice").context.niveau, "doctorant");
  assert.equal(store.readUserContext("bob").context.niveau, "master");
  const file = join(base, "agent", "studio-user-contexts.json");
  assert.deepEqual(Object.keys(JSON.parse(readFileSync(file, "utf8"))).sort(), ["alice", "bob"]);
  assert.equal(statSync(file).mode & 0o777, 0o600);
});
