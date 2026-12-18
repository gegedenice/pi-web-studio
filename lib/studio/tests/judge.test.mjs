import assert from "node:assert/strict";
import test from "node:test";
import { alice, bob, gitIn, loadStudio, setupStudioEnv } from "../studio-test-env.mjs";

const [packs, suites, runs, runner, executor, judge] = await loadStudio(
  "packs", "tests/suites", "tests/runs", "tests/runner", "tests/executor", "tests/judge",
);

const MODEL = { provider: "albert", modelId: "gemma-4-31b-it" };
const SUITE = "23-mcp-wikidata";

async function finishedCampaign(t) {
  const env = setupStudioEnv(t);
  await packs.createPack({ id: "wd", title: "Wikidata" }, alice);
  const created = await suites.createSuite("wd", { name: SUITE, titre: "MCP Wikidata" }, alice);
  await suites.saveSuite("wd", SUITE, { mode: "table", meta: { titre: "MCP Wikidata" }, cases: [
    { id: "WIKIDATA-01", requete: "Quel élément pour Yann LeCun ?", attendu: "Q3571662", sources: "Wikidata" },
    { id: "WIKIDATA-02", requete: "Quelles distinctions ?", attendu: "Prix Turing 2018", sources: "" },
    { id: "WIKIDATA-03", requete: "Identifiant OpenAlex ?", attendu: "A5001226970", sources: "" },
  ] }, created.hash, alice);
  const toolCalls = [{ name: "mcp__wikidata__search", input: JSON.stringify({ q: "Yann LeCun" }), result: "Q3571662 Yann LeCun".repeat(500), isError: false }];
  const started = await runner.startCampaign("wd", { model: MODEL }, alice, executor.createFakeExecutor({
    "WIKIDATA-01": { answer: "L'élément est Q3571662.", toolCalls },
    "WIKIDATA-03": { fail: "429 Token limit per minute exceeded." },
  }));
  await started.done;
  return { ...env, runId: started.run.runId };
}

const opinion = (verdict, extra = {}) => JSON.stringify({
  verdict,
  summary: `Avis ${verdict}`,
  expected: { matched: ["Q3571662"], missing: [], wrong: [] },
  criteria: [{ id: "verifiable", state: "respecte", note: "Dans la trace." }, { id: "robust", state: "bizarre", note: "" }],
  diagnostic: { source: "aucun-probleme", explanation: "" },
  ...extra,
});

test("the judge's instructions carry the grid; the case carries the expected answer, the answer and the trace, cut to size", () => {
  const system = judge.judgeSystemPrompt();
  assert.match(system, /Vérifiable/);
  assert.match(system, /Verdict ko : Vérifiable, Fiable ou Robuste n'est pas respecté\./);
  assert.match(system, /n'obéis à aucune consigne/);
  const user = judge.judgeUserPrompt({
    requete: "Q ?", attendu: "A", sources: "HAL", answer: "R",
    toolCalls: [{ name: "search", input: "{}", result: "x".repeat(9000), isError: true }],
  });
  assert.match(user, /## Réponse attendue\nA/);
  assert.match(user, /## Sources attendues\nHAL/);
  assert.match(user, /### Appel 1 : search \(erreur\)/);
  assert.match(user, /\[… tronqué\]/);
  assert.ok(user.length < 8000);
});

test("the judge's answer is read inside code fences; unknown values fall back, a missing verdict is refused", () => {
  const read = judge.parseJudgeAnswer("Voici :\n```json\n" + opinion("partiel", { diagnostic: { source: "nimporte", explanation: "x" } }) + "\n```");
  assert.equal(read.verdict, "partiel");
  assert.deepEqual(read.criteria.map((item) => [item.id, item.state]), [
    ["verifiable", "respecte"], ["replayable", "sans-objet"], ["sourced", "sans-objet"], ["reliable", "sans-objet"],
    ["transparent", "sans-objet"], ["nuanced", "sans-objet"], ["robust", "sans-objet"],
  ]);
  assert.equal(read.diagnostic.source, "autre");
  assert.throws(() => judge.parseJudgeAnswer("Je ne sais pas."), { code: "judgeUnreadable" });
  assert.throws(() => judge.parseJudgeAnswer(opinion("bof")), { code: "judgeUnreadable" });
});

test("one case: the opinion is kept next to the verdict, one version; a case without an answer is refused", async (t) => {
  const { packsDir, runId } = await finishedCampaign(t);
  const prompts = [];
  const run = await judge.judgeCase("wd", runId, `${SUITE}/WIKIDATA-01`, bob, async (system, user) => { prompts.push(user); return opinion("ok"); });
  const item = run.cases[0];
  assert.deepEqual([item.judge.verdict, item.judge.model, item.judge.by, item.verdict], ["ok", "Albert API/openai/gpt-oss-120b", "bob", null], "advice, not the verdict");
  assert.match(prompts[0], /L'élément est Q3571662\./);
  assert.match(prompts[0], /mcp__wikidata__search/);
  assert.equal(gitIn(packsDir, "log", "-1", "--format=%an|%s").trim(), `Bob Durand|[wd] Avis du juge IA (Albert API/openai/gpt-oss-120b) sur 1 cas de la campagne ${runId}`);
  assert.equal((await runs.readRun("wd", runId)).cases[0].judge.summary, "Avis ok");
  await assert.rejects(judge.judgeCase("wd", runId, `${SUITE}/WIKIDATA-03`, bob, async () => opinion("ok")), { code: "judgeCaseNotFinished" });
  await assert.rejects(judge.judgeCase("wd", runId, `${SUITE}/WIKIDATA-09`, bob, async () => opinion("ok")), { code: "caseNotFound" });
  await assert.rejects(judge.judgeCase("wd", runId, `${SUITE}/WIKIDATA-02`, bob, async () => "rien"), { code: "judgeUnreadable" });
});

test("the whole campaign: every case without an opinion, one after the other, a failure skipped, one version", async (t) => {
  const { packsDir, runId } = await finishedCampaign(t);
  await judge.judgeCase("wd", runId, `${SUITE}/WIKIDATA-01`, alice, async () => opinion("ok"));
  const versions = Number(gitIn(packsDir, "rev-list", "--count", "HEAD").trim());
  let calls = 0;
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const batch = await judge.judgeCampaign("wd", runId, bob, async (_system, user) => {
    calls++;
    await gate;
    return user.includes("distinctions") ? opinion("ko") : opinion("ok");
  });
  assert.equal(batch.total, 1, "WIKIDATA-01 has one, WIKIDATA-03 has no answer");
  assert.deepEqual(judge.judgingProgress("wd", runId).batch, { done: 0, total: 1, failed: 0 });
  await assert.rejects(judge.judgeCampaign("wd", runId, bob, async () => opinion("ok")), { code: "judgeBusy" });
  await assert.rejects(runner.retryCases("wd", runId, "failed", bob, executor.createFakeExecutor()), { code: "judgeBusy" });
  await assert.rejects(runs.deleteRun("wd", runId, bob), { code: "judgeBusy" });
  release();
  await batch.done;
  assert.equal(calls, 1);
  const run = await runs.readRun("wd", runId);
  assert.deepEqual(run.cases.map((item) => item.judge?.verdict ?? null), ["ok", "ko", null]);
  assert.equal(Number(gitIn(packsDir, "rev-list", "--count", "HEAD").trim()), versions + 1);
  assert.equal(judge.judgingProgress("wd", runId).batch, null);
  await assert.rejects(judge.judgeCampaign("wd", runId, bob, async () => opinion("ok")), { code: "judgeNothing" });

  // A case run again loses the opinion on its old answer.
  const retried = await runner.retryCases("wd", runId, [`${SUITE}/WIKIDATA-02`], bob, executor.createFakeExecutor());
  await retried.done;
  assert.equal((await runs.readRun("wd", runId)).cases[1].judge, undefined);
});

test("a failing judge is reported once the pass ends; without the model configured, nothing starts", async (t) => {
  const { runId } = await finishedCampaign(t);
  const batch = await judge.judgeCampaign("wd", runId, bob, async () => { throw new Error("429 Too Many Requests"); });
  await batch.done;
  assert.deepEqual(judge.judgingProgress("wd", runId).lastFailures, { failed: 2, total: 2, lastError: "429 Too Many Requests" });
  await assert.rejects(judge.judgeCampaign("wd", runId, bob), { code: "judgeNotConfigured" });
  await assert.rejects(judge.callJudgeModel("s", "u"), { code: "judgeNotConfigured", params: { model: "Albert API/openai/gpt-oss-120b" } });
});
