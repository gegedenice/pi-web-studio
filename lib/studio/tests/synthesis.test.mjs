import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { alice, bob, gitIn, loadStudio, setupStudioEnv } from "../studio-test-env.mjs";

const [packs, suites, runs, runner, executor, compare, synthesis, current, judge] = await loadStudio(
  "packs", "tests/suites", "tests/runs", "tests/runner", "tests/executor", "tests/compare", "tests/synthesis", "tests/current-cases", "tests/judge",
);

const GEMMA = { provider: "Albert API", modelId: "gemma-4-31b-it" };
const MISTRAL = { provider: "Albert API", modelId: "mistral-small" };
const SUITE = "recherche";

async function campaigns(t, caseCount = 3) {
  const env = setupStudioEnv(t);
  await packs.createPack({ id: "lr", title: "Revue" }, alice);
  const created = await suites.createSuite("lr", { name: SUITE, titre: "Recherche" }, alice);
  const cases = Array.from({ length: caseCount }, (_, index) => ({ id: `R-${String(index + 1).padStart(2, "0")}`, requete: `Question ${index + 1}`, attendu: `Attendu ${index + 1}`, sources: "" }));
  await suites.saveSuite("lr", SUITE, { mode: "table", meta: { titre: "Recherche" }, cases }, created.hash, alice);
  const ids = [];
  for (const [model, scripts] of [[GEMMA, { "R-03": { fail: "429" } }], [MISTRAL, {}], [GEMMA, {}]]) {
    const started = await runner.startCampaign("lr", { model }, alice, executor.createFakeExecutor(scripts));
    await started.done;
    ids.push(started.run.runId);
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  return { ...env, ids };
}

test("Comparaison by campaign: one column per model (its latest run unless all), totals per model", async (t) => {
  const { ids } = await campaigns(t);
  const [, mistralRun, latestGemma] = ids;
  await runs.saveVerdicts("lr", latestGemma, [
    { suite: SUITE, id: "R-01", verdict: "ok" }, { suite: SUITE, id: "R-02", verdict: "ko", comment: "Invente un DOI" },
  ], alice);
  await judge.judgeCase("lr", latestGemma, `${SUITE}/R-03`, bob, async () => JSON.stringify({ verdict: "partiel", summary: "s", diagnostic: { source: "invention", explanation: "e" } }));

  const all = await runs.readRuns("lr");
  assert.deepEqual(compare.campaignGroups(all).map((group) => [group.key, group.runCount, group.models]), [["recherche", 3, 2]]);
  const table = compare.compareGroup(all, null, { current: current.currentSuiteCases("lr") });
  assert.equal(table.group, "recherche");
  assert.deepEqual(table.columns.map((column) => [column.runId, column.model, column.latest]), [
    [latestGemma, "Albert API/gemma-4-31b-it", true],
    [mistralRun, "Albert API/mistral-small", true],
  ]);
  assert.equal(table.hiddenRuns, 1);
  assert.deepEqual(table.columns[0].counts, { ok: 1, partiel: 0, ko: 1, unjudged: 1, failed: 0 });
  assert.deepEqual(table.columns[0].aiCounts, { ok: 0, partiel: 1, ko: 0 });
  assert.equal(table.cells[`${SUITE}/R-03`][latestGemma].judgeVerdict, "partiel");
  const withAll = compare.compareGroup(all, "recherche", { all: true });
  assert.equal(withAll.columns.length, 3);
  assert.deepEqual(withAll.columns[2].counts, { ok: 0, partiel: 0, ko: 0, unjudged: 2, failed: 1 }, "the older gemma run, its 429");
});

test("the synthesis reads each case per model (verdict, comment, diagnostic, answer excerpt) within a budget", async (t) => {
  const { ids } = await campaigns(t);
  await runs.saveVerdicts("lr", ids[2], [{ suite: SUITE, id: "R-02", verdict: "ko", comment: "Invente un DOI" }], alice);
  const all = await runs.readRuns("lr");
  const table = compare.compareGroup(all, "recherche");
  const { text, excerpt } = synthesis.synthesisUserPrompt(table, new Map(all.map((run) => [run.runId, run])), { recherche: "Recherche" });
  assert.match(text, /# Campagne : Recherche/);
  assert.match(text, /Attendu : Attendu 2/);
  assert.match(text, /- Albert API\/gemma-4-31b-it : KO ; commentaire : Invente un DOI ; réponse : « Réponse de gemma-4-31b-it à R-02 »/);
  assert.match(text, /- Albert API\/mistral-small : non jugé/);
  assert.equal(excerpt, 600);
  assert.match(synthesis.synthesisSystemPrompt(), /## Classement[\s\S]*## Limites/);

  // Many cases: the excerpts shrink, then go, and the prompt says so.
  const big = { ...table, rows: Array.from({ length: 400 }, (_, index) => ({ ...table.rows[0], key: `k${index}` })), cells: {} };
  const many = synthesis.synthesisUserPrompt(big, new Map(), {});
  assert.ok(many.excerpt < 600);
  const huge = synthesis.synthesisUserPrompt({ ...big, rows: Array.from({ length: 3000 }, (_, index) => ({ ...table.rows[0], key: `k${index}` })) }, new Map(), {});
  assert.equal(huge.excerpt, 0);
  assert.match(huge.text, /extraits de réponses ont été omis/);
});

test("a synthesis is kept as one version, shown out of date once a verdict changes, and deleted", async (t) => {
  const { packsDir, ids } = await campaigns(t);
  await assert.rejects(synthesis.createSynthesis("lr", "recherche", {}, bob, async () => "x"), { code: "synthesisUnjudged" });
  await runs.saveVerdicts("lr", ids[2], [{ suite: SUITE, id: "R-01", verdict: "ok" }], alice);
  const prompts = [];
  const made = await synthesis.createSynthesis("lr", "recherche", {}, bob, async (system, user) => { prompts.push(user); return "## Classement\n1. gemma"; });
  assert.deepEqual([made.models.length, made.judged, made.cases, made.all, made.model], [2, 1, 3, false, "Albert API/openai/gpt-oss-120b"]);
  assert.ok(existsSync(join(packsDir, "lr/.studio/syntheses", `${made.id}.json`)));
  assert.equal(gitIn(packsDir, "log", "-1", "--format=%an|%s").trim(), "Bob Durand|[lr] Synthèse IA de la campagne Recherche (2 modèles)");
  assert.equal(gitIn(packsDir, "status", "--porcelain").trim(), "");

  const list = () => runs.readRuns("lr").then((all) => synthesis.listSyntheses("lr", "recherche", all, current.currentSuiteCases("lr")));
  assert.deepEqual((await list()).map((item) => [item.id, item.outdated]), [[made.id, false]]);
  await runs.saveVerdicts("lr", ids[2], [{ suite: SUITE, id: "R-02", verdict: "partiel" }], alice);
  assert.equal((await list())[0].outdated, true, "a verdict changed since");

  await assert.rejects(synthesis.createSynthesis("lr", "autre", {}, bob, async () => "x"), { code: "synthesisNothing" });
  await synthesis.deleteSynthesis("lr", made.id, alice);
  assert.deepEqual(await list(), []);
  await assert.rejects(synthesis.deleteSynthesis("lr", made.id, alice), { code: "synthesisNotFound" });
  await assert.rejects(synthesis.deleteSynthesis("lr", "../x", alice), { code: "invalidRequest" });
});
