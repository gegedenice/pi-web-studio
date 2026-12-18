import type { SuiteCase } from "./parse";
import { caseKey, type RunFile } from "./run-types";
import { listSuiteNames, readSuite } from "./suites";

// « Attendu modifié depuis ce run » (STUDIO-NOTES §23): a campaign keeps each
// case as it was run; the suites in tests/ may have been edited since. The
// question never changes (a postulate of the tests), only the expected answer
// may: compared here, shown beside the campaign's, never written into it.
// « Relancer » takes the current version of the case.

/** The pack's cases as tests/ holds them now, by `suite/id`; an unreadable suite is skipped. */
export function currentSuiteCases(packId: string): Map<string, SuiteCase> {
  const cases = new Map<string, SuiteCase>();
  for (const name of listSuiteNames(packId)) {
    try {
      for (const item of readSuite(packId, name).cases) cases.set(caseKey({ suite: name, id: item.id }), item);
    } catch {
      // A suite that cannot be read changes nothing shown.
    }
  }
  return cases;
}

/**
 * The cases of `run` that tests/ no longer holds (spec S4, « Test supprimé ou
 * renommé depuis ce run »): their suite is gone, or it was read and has no
 * such id. A suite that cannot be read now says nothing either way.
 */
export function missingCases(packId: string, run: RunFile): string[] {
  const names = new Set(listSuiteNames(packId));
  const readable = new Map<string, Set<string>>();
  for (const name of new Set(run.cases.map((item) => item.suite))) {
    if (!names.has(name)) continue;
    try {
      readable.set(name, new Set(readSuite(packId, name).cases.map((item) => item.id)));
    } catch {
      // unreadable: not reported as missing
    }
  }
  return run.cases
    .filter((item) => !names.has(item.suite) || (readable.has(item.suite) && !readable.get(item.suite)!.has(item.id)))
    .map(caseKey);
}

/** Spaces and line breaks aside: a re-wrapped expected answer is the same one. */
export function sameText(a: string, b: string): boolean {
  const normalize = (text: string) => text.replace(/\s+/g, " ").trim();
  return normalize(a) === normalize(b);
}

/** The current expected answer of each case of `run` whose expected answer changed since it was run. */
export function changedExpectations(run: RunFile, current: Map<string, SuiteCase>): Record<string, string> {
  const changed: Record<string, string> = {};
  for (const item of run.cases) {
    const now = current.get(caseKey(item));
    if (now && !sameText(now.attendu, item.attendu)) changed[caseKey(item)] = now.attendu;
  }
  return changed;
}
