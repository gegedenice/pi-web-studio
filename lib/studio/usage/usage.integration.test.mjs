// Usage tests (STUDIO-NOTES §27) on a real Chatbot conversation: the pack's
// grid (default, then saved), one evaluation per conversation and tester with
// a copy of the exchange and the context, blocking on one critical anomaly.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import test from "node:test";
import { alice, bob, gitIn, loadStudio, setupStudioEnv } from "../studio-test-env.mjs";

const [packs, chat, rpc, grid, evaluations, context] = await loadStudio("packs", "chat", "../rpc-manager", "usage/grid", "usage/evaluations", "user-context");
const { trustPacksDirectory } = await import("../trust-packs.mjs");

function fakeModel() {
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => { body += chunk; });
    req.on("end", () => {
      const request = JSON.parse(body);
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      const chunk = (data) => res.write(`data: ${JSON.stringify({ id: "x", object: "chat.completion.chunk", model: request.model, ...data })}\n\n`);
      chunk({ choices: [{ index: 0, delta: { role: "assistant", content: `Réponse ${request.messages.filter((m) => m.role === "user").length}` } }] });
      chunk({ choices: [{ index: 0, delta: {}, finish_reason: "stop" }], usage: { prompt_tokens: 10, completion_tokens: 2, total_tokens: 12 } });
      res.end("data: [DONE]\n\n");
    });
  });
  return {
    listen: () => new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server.address().port))),
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

async function prompt(sessionId, message) {
  const session = rpc.getRpcSession(sessionId);
  const done = new Promise((resolve) => {
    const off = session.onEvent((event) => { if (event.type === "prompt_done") { off(); resolve(); } });
  });
  await session.send({ type: "prompt", message });
  await done;
}

test("the pack's grid: the default until saved, cleaned, versioned", async (t) => {
  const { packsDir } = setupStudioEnv(t);
  await packs.createPack({ id: "lr", title: "Revue" }, alice);
  const initial = grid.readUsageGrid("lr");
  assert.deepEqual([initial.saved, initial.grid.criteria.length, initial.grid.anomalies.length], [false, 9, 6]);
  assert.equal(initial.grid.anomalies[2].label, "Prétend avoir lu un texte intégral qu'il n'a pas consulté");
  const saved = await grid.saveUsageGrid("lr", { criteria: [{ id: "besoin", label: "Compréhension de mon besoin" }, { label: "Accessibilité des réponses", help: "Lisible sans jargon" }, { label: "  " }], anomalies: [] }, alice);
  assert.deepEqual(saved.grid.criteria.map((item) => item.id), ["besoin", "accessibilite-des-reponses"]);
  assert.notEqual(saved.version, initial.version);
  assert.equal(grid.readUsageGrid("lr").saved, true);
  assert.equal(gitIn(packsDir, "log", "-1", "--format=%s").trim(), "[lr] Modifie la grille des tests d'usage");
  await assert.rejects(grid.saveUsageGrid("lr", { criteria: [] }, alice), { code: "usageGridEmpty" });
});

test("a conversation evaluated by two testers: exchange and context copied, blocking on one anomaly, one version each", { timeout: 60_000 }, async (t) => {
  const { base, packsDir } = setupStudioEnv(t);
  const model = fakeModel();
  const port = await model.listen();
  t.after(() => model.close());
  const agentDir = join(base, "agent");
  mkdirSync(agentDir, { recursive: true });
  writeFileSync(join(agentDir, "models.json"), JSON.stringify({ providers: { "albert-test": { baseUrl: `http://127.0.0.1:${port}/v1`, api: "openai-completions", apiKey: "local", models: [{ id: "rapide" }] } } }));
  trustPacksDirectory({ agentDir, packsDir });
  await packs.createPack({ id: "lr", title: "Revue" }, alice);
  await packs.updatePackConfig("lr", { defaultModel: { provider: "albert-test", modelId: "rapide" } }, alice);

  const started = await chat.startPackChat("lr", {}, "Alice Martin");
  t.after(() => rpc.getRpcSession(started.id)?.shutdown());
  await assert.rejects(evaluations.saveUsageEvaluation("lr", { sessionId: started.id, ratings: { besoin: "ok" } }, alice), (error) => ["chatNotFound", "usageConversationEmpty"].includes(error.code), "nothing to evaluate yet");
  await prompt(started.id, context.withContext("Une revue sur l'IA en bibliothèque", { niveau: "doctorant" }));
  await prompt(started.id, "1c, OK lance");

  await assert.rejects(evaluations.saveUsageEvaluation("lr", { sessionId: started.id }, alice), { code: "usageEvaluationEmpty" });
  await assert.rejects(evaluations.saveUsageEvaluation("lr", { sessionId: started.id, ratings: { besoin: "bien" } }, alice), { code: "invalidRequest" });
  await assert.rejects(evaluations.saveUsageEvaluation("lr", { sessionId: "00000000-aaaa", ratings: { besoin: "ok" } }, alice), { code: "chatNotFound" });

  const mine = await evaluations.saveUsageEvaluation("lr", {
    sessionId: started.id,
    ratings: { besoin: "ok", cadrage: "partiel", inconnu: "ok", fiabilite: "ko", utilite: "na" },
    anomalies: [{ id: "reference-inventee", note: "Le 3e article n'existe pas" }, { id: "absente" }],
    positives: "Cadrage rapide",
    issues: "Une référence inventée",
    improvements: "",
  }, alice);
  assert.deepEqual(mine.exchange.map((turn) => turn.user), ["Une revue sur l'IA en bibliothèque", "1c, OK lance"], "the context block is not in the copy");
  assert.equal(mine.context, "Niveau : doctorant");
  assert.deepEqual(mine.models, ["albert-test/rapide"]);
  assert.equal(mine.ratings.length, 9);
  assert.deepEqual(mine.ratings.filter((item) => item.rating).map((item) => [item.id, item.rating]), [["besoin", "ok"], ["cadrage", "partiel"], ["fiabilite", "ko"], ["utilite", "na"]]);
  assert.deepEqual(mine.anomalies, [{ id: "reference-inventee", label: "Référence bibliographique inventée", note: "Le 3e article n'existe pas" }]);
  assert.equal(gitIn(packsDir, "log", "-1", "--format=%an|%s").trim(), `Alice Martin|[lr] Évaluation d'usage de « ${started.name} » (bloquante)`);

  await evaluations.saveUsageEvaluation("lr", { sessionId: started.id, ratings: { besoin: "partiel" } }, bob);
  const again = await evaluations.saveUsageEvaluation("lr", { sessionId: started.id, ratings: { besoin: "ok", fiabilite: "partiel" }, anomalies: [] }, alice);
  assert.equal(again.createdAt, mine.createdAt, "the same evaluation, saved again");
  assert.equal(evaluations.conversationEvaluations("lr", started.id).length, 2);
  assert.deepEqual(evaluations.chatEvaluationStates("lr", "alice")[started.id], { count: 2, blocking: false, mine: true });
  assert.deepEqual(evaluations.chatEvaluationStates("lr", "carol")[started.id], { count: 2, blocking: false, mine: false });

  await evaluations.deleteUsageEvaluation("lr", started.id, bob);
  assert.equal(evaluations.listUsageEvaluations("lr").length, 1);
  await assert.rejects(evaluations.deleteUsageEvaluation("lr", started.id, bob), { code: "usageEvaluationNotFound" });
  assert.equal(gitIn(packsDir, "status", "--porcelain").trim(), "");
});
