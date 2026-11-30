import type { PackJourney } from "../types";
import { changedExpectations } from "./current-cases";
import type { SuiteCase } from "./parse";
import { caseKey, type CaseStatus, type RunFile, type Verdict } from "./run-types";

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
