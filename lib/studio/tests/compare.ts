import type { PackJourney } from "../types";
import { changedExpectations } from "./current-cases";
import type { SuiteCase } from "./parse";
import { campaignGroupKey, caseKey, type CaseStatus, type RunFile, type Verdict } from "./run-types";

// Cases × campaigns (STUDIO.md lot 2, Comparaison): one row per case met in any
// campaign, one column per campaign, the verdict (or the status) in each cell.

export interface ComparisonRow {
  key: string;
  suite: string;
  id: string;
  requete: string;
}

export interface ComparisonColumn {
  runId: string;
  model: string;
  /** The suites of the campaign, within the filter. */
  suites: string[];
  /** Login of the person who started it; the route adds `startedByName`. */
  startedBy: string;
  startedByName?: string;
  startedAt: string;
  packCommit: string;
}

export interface ComparisonCell {
  status: CaseStatus;
  verdict: Verdict;
  comment: string;
  /** The expected answer in tests/ changed since this campaign ran the case (STUDIO-NOTES §23). */
  expectedChanged?: boolean;
}

export interface Comparison {
  suites: string[];
  /** Suite titles by name, for the suites that still exist (added by the route). */
  titles?: Record<string, string>;
  rows: ComparisonRow[];
  columns: ComparisonColumn[];
  cells: Record<string, Record<string, ComparisonCell>>;
}

export function compareRuns(runs: RunFile[], suite?: string | null, current?: Map<string, SuiteCase>): Comparison {
  const rows = new Map<string, ComparisonRow>();
  const cells: Comparison["cells"] = {};
  const columns: ComparisonColumn[] = [];
  const suites = new Set<string>();
  for (const run of [...runs].sort((a, b) => a.startedAt.localeCompare(b.startedAt))) {
    const cases = run.cases.filter((item) => {
      suites.add(item.suite);
      return !suite || item.suite === suite;
    });
    if (!cases.length) continue;
    columns.push({
      runId: run.runId,
      model: `${run.model.provider}/${run.model.id}`,
      suites: [...new Set(cases.map((item) => item.suite))],
      startedBy: run.startedBy,
      startedAt: run.startedAt,
      packCommit: run.packCommit,
    });
    const changed = current ? changedExpectations(run, current) : {};
    for (const item of cases) {
      const key = caseKey(item);
      if (!rows.has(key)) rows.set(key, { key, suite: item.suite, id: item.id, requete: item.requete });
      (cells[key] ??= {})[run.runId] = { status: item.status, verdict: item.verdict, comment: item.comment, ...(key in changed ? { expectedChanged: true } : {}) };
    }
  }
  return {
    suites: [...suites].sort(),
    rows: [...rows.values()].sort((a, b) => a.suite.localeCompare(b.suite) || a.id.localeCompare(b.id, undefined, { numeric: true })),
    columns,
    cells,
  };
}

/** Évaluer: ready once a finished campaign has every case judged; in progress with suites or campaigns. */
export function evaluateStep(suiteCount: number, runs: RunFile[]): PackJourney["evaluate"] {
  if (runs.some((run) => run.status !== "en-cours" && run.cases.length > 0 && run.cases.every((item) => item.verdict !== null))) return "ready";
  return suiteCount > 0 || runs.length > 0 ? "progress" : "todo";
}

// Comparaison by campaign (STUDIO-NOTES §24): one campaign (a set of suites),
// one column per model (its latest run unless all are asked for), per-model
// totals for the « Synthèse » view and per-case cells for « Par cas ».

export interface CampaignGroup {
  key: string;
  suites: string[];
  latestAt: string;
  runCount: number;
  models: number;
}

export interface ModelColumn extends ComparisonColumn {
  /** Human verdicts; `unjudged`: finished with no verdict; `failed`: error or timeout. */
  counts: { ok: number; partiel: number; ko: number; unjudged: number; failed: number };
  /** AI verdicts on the cases without a human one. */
  aiCounts: { ok: number; partiel: number; ko: number };
  judged: number;
  total: number;
  avgDurationMs: number | null;
  /** The model's latest run in this campaign. */
  latest: boolean;
}

export interface GroupCell extends ComparisonCell {
  judgeVerdict?: "ok" | "partiel" | "ko";
}

export interface GroupComparison {
  groups: CampaignGroup[];
  group: string | null;
  columns: ModelColumn[];
  rows: (ComparisonRow & { attendu: string })[];
  cells: Record<string, Record<string, GroupCell>>;
  /** Older runs of the same models, left out unless `all`. */
  hiddenRuns: number;
}

function runSuites(run: RunFile): string[] {
  return [...new Set(run.cases.map((item) => item.suite))];
}

/** The pack's campaigns, newest first. */
export function campaignGroups(runs: RunFile[]): CampaignGroup[] {
  const groups = new Map<string, CampaignGroup & { modelSet: Set<string> }>();
  for (const run of runs) {
    const suites = runSuites(run);
    const key = campaignGroupKey(suites);
    const group = groups.get(key) ?? { key, suites: [...suites].sort(), latestAt: "", runCount: 0, models: 0, modelSet: new Set<string>() };
    group.runCount++;
    group.modelSet.add(`${run.model.provider}/${run.model.id}`);
    if (run.startedAt > group.latestAt) group.latestAt = run.startedAt;
    groups.set(key, group);
  }
  return [...groups.values()]
    .map(({ modelSet, ...group }) => ({ ...group, models: modelSet.size }))
    .sort((a, b) => b.latestAt.localeCompare(a.latestAt));
}

/** The runs a comparison of `groupKey` shows: the latest per model, or all, newest first. */
export function groupRuns(runs: RunFile[], groupKey: string, all = false): { shown: RunFile[]; hidden: number } {
  const inGroup = runs.filter((run) => campaignGroupKey(runSuites(run)) === groupKey).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  if (all) return { shown: inGroup, hidden: 0 };
  const seen = new Set<string>();
  const shown = inGroup.filter((run) => {
    const model = `${run.model.provider}/${run.model.id}`;
    if (seen.has(model)) return false;
    seen.add(model);
    return true;
  });
  return { shown, hidden: inGroup.length - shown.length };
}

export function compareGroup(runs: RunFile[], groupKey?: string | null, options: { all?: boolean; current?: Map<string, SuiteCase> } = {}): GroupComparison {
  const groups = campaignGroups(runs);
  const group = groups.find((item) => item.key === groupKey)?.key ?? groups[0]?.key ?? null;
  if (!group) return { groups, group: null, columns: [], rows: [], cells: {}, hiddenRuns: 0 };
  const { shown, hidden } = groupRuns(runs, group, options.all);
  const latestByModel = new Set(groupRuns(runs, group).shown.map((run) => run.runId));
  const rows = new Map<string, ComparisonRow & { attendu: string }>();
  const cells: GroupComparison["cells"] = {};
  const columns: ModelColumn[] = shown.map((run) => {
    const changed = options.current ? changedExpectations(run, options.current) : {};
    const counts = { ok: 0, partiel: 0, ko: 0, unjudged: 0, failed: 0 };
    const aiCounts = { ok: 0, partiel: 0, ko: 0 };
    let duration = 0;
    let timed = 0;
    for (const item of run.cases) {
      const key = caseKey(item);
      if (!rows.has(key)) rows.set(key, { key, suite: item.suite, id: item.id, requete: item.requete, attendu: options.current?.get(key)?.attendu ?? item.attendu });
      (cells[key] ??= {})[run.runId] = {
        status: item.status,
        verdict: item.verdict,
        comment: item.comment,
        ...(item.judge ? { judgeVerdict: item.judge.verdict } : {}),
        ...(key in changed ? { expectedChanged: true } : {}),
      };
      if (item.verdict) counts[item.verdict]++;
      else if (item.status === "erreur" || item.status === "timeout") counts.failed++;
      else counts.unjudged++;
      if (!item.verdict && item.judge) aiCounts[item.judge.verdict]++;
      if (item.status === "termine" && item.durationMs > 0) {
        duration += item.durationMs;
        timed++;
      }
    }
    return {
      runId: run.runId,
      model: `${run.model.provider}/${run.model.id}`,
      suites: runSuites(run),
      startedBy: run.startedBy,
      startedAt: run.startedAt,
      packCommit: run.packCommit,
      counts,
      aiCounts,
      judged: counts.ok + counts.partiel + counts.ko,
      total: run.cases.length,
      avgDurationMs: timed ? Math.round(duration / timed) : null,
      latest: latestByModel.has(run.runId),
    };
  });
  return {
    groups,
    group,
    columns,
    rows: [...rows.values()].sort((a, b) => a.suite.localeCompare(b.suite) || a.id.localeCompare(b.id, undefined, { numeric: true })),
    cells,
    hiddenRuns: hidden,
  };
}
