// Campaigns running in this server process (globalThis survives hot reload and
// is shared by every route bundle), so other modules can tell a live campaign
// from one a restart interrupted, and leave its files out of "changed outside
// the Studio" until the campaign records them.

interface ActiveRun {
  packId: string;
  runId: string;
  controller: AbortController;
}

const KEY = Symbol.for("pi-studio:active-runs");

function registry(): Map<string, ActiveRun> {
  const store = globalThis as Record<symbol, Map<string, ActiveRun> | undefined>;
  return (store[KEY] ??= new Map());
}

const id = (packId: string, runId: string) => `${packId}\0${runId}`;

export function markRunActive(packId: string, runId: string, controller: AbortController): void {
  registry().set(id(packId, runId), { packId, runId, controller });
}

export function markRunDone(packId: string, runId: string): void {
  registry().delete(id(packId, runId));
}

export function isRunActive(packId: string, runId: string): boolean {
  return registry().has(id(packId, runId));
}

export function activeRunController(packId: string, runId: string): AbortController | undefined {
  return registry().get(id(packId, runId))?.controller;
}

export function activeRunIds(packId: string): string[] {
  return [...registry().values()].filter((run) => run.packId === packId).map((run) => run.runId);
}

export interface JudgingBatch { done: number; total: number; failed: number; lastError?: string }

// The LLM judge at work on a campaign (STUDIO-NOTES §22): which cases, and the
// campaign-wide pass's progress. Relaunching or deleting waits for it.
type GlobalWithJudging = typeof globalThis & { __piStudioJudging?: Map<string, { cases: Set<string>; batch?: JudgingBatch }> };

function judgingMap() {
  const scope = globalThis as GlobalWithJudging;
  scope.__piStudioJudging ??= new Map();
  return scope.__piStudioJudging;
}

export function judgingState(packId: string, runId: string) {
  return judgingMap().get(`${packId}/${runId}`);
}

export function isJudging(packId: string, runId: string): boolean {
  return Boolean(judgingState(packId, runId)?.cases.size || judgingState(packId, runId)?.batch);
}

/** The judge takes `caseKey`; false when it already is on it. */
export function startJudging(packId: string, runId: string, caseKey: string): boolean {
  const key = `${packId}/${runId}`;
  const state = judgingMap().get(key) ?? { cases: new Set<string>() };
  if (state.cases.has(caseKey)) return false;
  state.cases.add(caseKey);
  judgingMap().set(key, state);
  return true;
}

export function endJudging(packId: string, runId: string, caseKey: string): void {
  const key = `${packId}/${runId}`;
  const state = judgingMap().get(key);
  if (!state) return;
  state.cases.delete(caseKey);
  if (!state.cases.size && !state.batch) judgingMap().delete(key);
}

export function setJudgingBatch(packId: string, runId: string, batch: JudgingBatch | undefined): void {
  const key = `${packId}/${runId}`;
  const state = judgingMap().get(key) ?? { cases: new Set<string>() };
  if (batch) state.batch = batch;
  else delete state.batch;
  if (!state.cases.size && !state.batch) judgingMap().delete(key);
  else judgingMap().set(key, state);
}
