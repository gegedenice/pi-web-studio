// Spec S2 through a real pi-web session: the request with its context block,
// then each follow-up once the agent's turn ended, in the same session; a turn
// ending in error keeps the next follow-up from being sent (« incomplet »).
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import test from "node:test";
import { alice, loadStudio, setupStudioEnv } from "../studio-test-env.mjs";

const [packs, suites, runner, runs, piExecutorModule] = await loadStudio("packs", "tests/suites", "tests/runner", "tests/runs", "tests/pi-executor");
const { trustPacksDirectory } = await import("../trust-packs.mjs");

function fakeModel(failOn) {
  const requests = [];
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => { body += chunk; });
    req.on("end", () => {
      const request = JSON.parse(body);
      requests.push(request);
      const users = request.messages.filter((message) => message.role === "user").map((message) => typeof message.content === "string" ? message.content : message.content.map((part) => part.text ?? "").join(""));
      const last = users.at(-1) ?? "";
      if (failOn && last.includes(failOn)) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: { message: "refusé par le faux modèle" } }));
        return;
      }
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      const chunk = (data) => res.write(`data: ${JSON.stringify({ id: "x", object: "chat.completion.chunk", model: request.model, ...data })}\n\n`);
      chunk({ choices: [{ index: 0, delta: { role: "assistant", content: `Tour ${users.length} : reçu « ${last.slice(-20)} »` } }] });
      chunk({ choices: [{ index: 0, delta: {}, finish_reason: "stop" }], usage: { prompt_tokens: 10, completion_tokens: 2, total_tokens: 12 } });
      res.end("data: [DONE]\n\n");
    });
  });
  return {
    requests,
    listen: () => new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server.address().port))),
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

test("a case in three turns plays end to end in one session; a failing turn leaves it incomplete", { timeout: 120_000 }, async (t) => {
  const { base, packsDir } = setupStudioEnv(t);
  const model = fakeModel("PANNE");
  const port = await model.listen();
  t.after(() => model.close());
  const agentDir = join(base, "agent");
  mkdirSync(agentDir, { recursive: true });
  writeFileSync(join(agentDir, "models.json"), JSON.stringify({ providers: { "albert-test": { baseUrl: `http://127.0.0.1:${port}/v1`, api: "openai-completions", apiKey: "local", models: [{ id: "rapide" }] } } }));
  trustPacksDirectory({ agentDir, packsDir });
  await packs.createPack({ id: "lr", title: "Revue" }, alice);
  const created = await suites.createSuite("lr", { name: "cadrage", titre: "Cadrage" }, alice);
  await suites.saveSuite("lr", "cadrage", { mode: "table", meta: {}, cases: [
    { id: "CADRAGE-10", requete: "revue sur l'IA dans les bibliothèques", attendu: "x", sources: "", contexte: "niveau: master", relances: "1c, 2a, 3 a+d+e, 4 OK ;; OK, lance" },
    { id: "CADRAGE-12", requete: "Une revue", attendu: "x", sources: "", contexte: "", relances: "PANNE ;; jamais envoyé" },
  ] }, created.hash, alice);

  const started = await runner.startCampaign("lr", { model: { provider: "albert-test", modelId: "rapide" }, timeoutMs: 20_000 }, alice, piExecutorModule.piExecutor);
  await started.done;
  const run = await runs.readRun("lr", started.run.runId);
  const [full, broken] = run.cases;

  assert.deepEqual([full.status, full.turnsPlayed, full.exchange.length], ["termine", 3, 3]);
  assert.match(full.exchange[0].user, /^<contexte_usager>\nNiveau : master\n<\/contexte_usager>\n\nrevue sur l'IA/);
  assert.deepEqual(full.exchange.slice(1).map((turn) => turn.user), ["1c, 2a, 3 a+d+e, 4 OK", "OK, lance"]);
  assert.match(full.answer, /^Tour 3 : /);
  // One session: each request carries the turns before it.
  const forFull = model.requests.filter((request) => JSON.stringify(request.messages).includes("bibliothèques"));
  assert.deepEqual(forFull.map((request) => request.messages.filter((message) => message.role === "user").length), [1, 2, 3]);
  const transcript = readFileSync(join(packsDir, "lr/.studio/runs", run.runId, "cases/CADRAGE-10.md"), "utf8");
  assert.equal((transcript.match(/### Utilisatrice/g) ?? []).length, 3);

  assert.equal(broken.status, "incomplet");
  assert.equal(broken.turnsPlayed, 1);
  assert.ok(!model.requests.some((request) => JSON.stringify(request.messages).includes("jamais envoyé")), "the follow-up after the failing turn is not sent");
});
