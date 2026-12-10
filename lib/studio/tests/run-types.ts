// Campaign files (STUDIO.md §2.4), shared by the server and the pages: no Node imports.

/** `incomplet` (spec S2): a turn before the last ended in error or timeout, the next follow-up was not sent. */
export const CASE_STATUSES = ["en-attente", "en-cours", "termine", "erreur", "timeout", "incomplet"] as const;
export type CaseStatus = (typeof CASE_STATUSES)[number];
export const VERDICTS = ["ok", "partiel", "ko"] as const;
export type Verdict = (typeof VERDICTS)[number] | null;
export type RunStatus = "en-cours" | "terminee" | "arretee" | "interrompue";

export interface RunToolCall {
  name: string;
  /** Arguments as JSON, shortened. */
  input: string;
  /** Result text, shortened. */
  result: string;
  isError: boolean;
  /** Refused by pi-web's read-only MCP rule (the server does not mark the tool readOnlyHint). */
  blocked?: boolean;
}

export interface RunCase {
  suite: string;
  id: string;
  requete: string;
  attendu: string;
  sources: string;
  status: CaseStatus;
  durationMs: number;
  tokens: { input: number; output: number };
  /** Spec S2: the user's context (the suite's `contexte` cell), put before the request as a block. */
  contexte?: string;
  /** Spec S2: the follow-up messages (the suite's `relances` cell, `;;`-separated). */
  relances?: string;
  /** Turns of the agent that ended normally, when the case has follow-ups. */
  turnsPlayed?: number;
  /** Spec S3: each ```mermaid block of the agent's answers, parsed or not (mermaid's own parser). */
  mermaid?: { status: "rendu" | "erreur" | "non-verifie"; error?: string }[];
  /** The exchange turn by turn (user message, agent's answer), when the case has follow-ups. */
  exchange?: { user: string; answer: string }[];
  /** Relative to the run folder: `cases/<id>.md`. */
  transcript: string;
  sessionId?: string;
  sessionFile?: string;
  answer?: string;
  error?: string;
  toolCalls?: RunToolCall[];
  verdict: Verdict;
  comment: string;
  reviewedBy?: string;
  reviewedAt?: string;
  /** Times the case was run in this campaign, when it was run again (« Relancer »); absent: once. */
  attempts?: number;
  retriedAt?: string;
  retriedBy?: string;
  /** The pack's version for the last attempt, when it is not the campaign's (`packCommit`). */
  packCommit?: string;
  /** When « Relancer » brought in an expected answer edited in tests/ since the case was run (STUDIO-NOTES §23). */
  expectedUpdatedAt?: string;
  /** The LLM judge's opinion (« Demander l'avis de l'IA », STUDIO-NOTES §22): advice, never the verdict. */
  judge?: JudgeOpinion;
}

export const JUDGE_CRITERIA = ["verifiable", "replayable", "sourced", "reliable", "transparent", "nuanced", "robust"] as const;
export type JudgeCriterion = (typeof JUDGE_CRITERIA)[number];
export const JUDGE_CRITERION_STATES = ["respecte", "non-respecte", "sans-objet"] as const;
/** Where a problem in the answer comes from, as the judge reads the trace. */
export const JUDGE_SOURCES = [
  "aucun-probleme",
  "outil-sans-resultat",
  "outil-en-erreur",
  "mauvaise-lecture",
  "invention",
  "consigne-suivie",
  "reponse-incomplete",
  "hors-perimetre",
  "autre",
] as const;
export type JudgeSource = (typeof JUDGE_SOURCES)[number];

export interface JudgeOpinion {
  /** `provider/model` that gave it. */
  model: string;
  at: string;
  /** Who asked for it. */
  by: string;
  verdict: "ok" | "partiel" | "ko";
  summary: string;
  expected: { matched: string[]; missing: string[]; wrong: string[] };
  criteria: { id: JudgeCriterion; state: (typeof JUDGE_CRITERION_STATES)[number]; note: string }[];
  diagnostic: { source: JudgeSource; explanation: string };
}

/** A case the judge can read: it ran to the end and answered. */
export function isJudgeableCase(item: Pick<RunCase, "status" | "answer">): boolean {
  return item.status === "termine" && Boolean(item.answer?.trim());
}

/** A case that ended without an answer to judge: what « Relancer les cas en échec » runs again. */
export function isFailedCase(item: Pick<RunCase, "status">): boolean {
  return item.status === "erreur" || item.status === "timeout" || item.status === "incomplet";
}

export interface RunFile {
  runId: string;
  pack: string;
  packCommit: string;
  model: { provider: string; id: string };
  startedBy: string;
  startedAt: string;
  finishedAt?: string;
  status: RunStatus;
  /** `mcpTools`: "all" lifts pi-web's block on MCP tools without readOnlyHint; absent in campaigns before lot 3 (read-only). */
  options: { timeoutMs: number; concurrency: number; tools: string[]; mcpTools?: "all" | "read-only"; thinkingLevel?: string };
  cases: RunCase[];
}

export interface RunSummary {
  runId: string;
  model: { provider: string; id: string };
  startedAt: string;
  startedBy: string;
  /** `startedBy` as people read it (studio-users.json), for the campaign's label. */
  startedByName: string;
  status: RunStatus;
  packCommit: string;
  counts: Record<CaseStatus, number>;
  reviewed: number;
  total: number;
  suites: string[];
}

/**
 * What a campaign is about, for a person: its suites' titles (a deleted suite
 * keeps its identifier), "N02 Serveur MCP HAL" or "N02 Serveur MCP HAL +2".
 */
export function campaignSuitesLabel(suiteNames: readonly string[], titles: Readonly<Record<string, string>>): string {
  const named = suiteNames.map((name) => titles[name] || name);
  return named.length > 2 ? `${named[0]} +${named.length - 1}` : named.join(", ");
}

/**
 * A campaign as people think of it (STUDIO-NOTES §24): a set of suites, run
 * once per model. Its runs share this key: the suites, sorted, joined by "+".
 */
export function campaignGroupKey(suites: readonly string[]): string {
  return [...new Set(suites)].sort().join("+");
}

/** Cases that ended without an answer (error, timeout): what « ↻ » counts. */
export function failedCount(counts: Readonly<Record<CaseStatus, number>>): number {
  return (counts.erreur ?? 0) + (counts.timeout ?? 0) + (counts.incomplet ?? 0);
}

export function caseKey(item: { suite: string; id: string }): string {
  return `${item.suite}/${item.id}`;
}
