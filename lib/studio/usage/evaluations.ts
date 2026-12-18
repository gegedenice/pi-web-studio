import { readdirSync } from "node:fs";
import { StudioError } from "../errors";
import { readPackText, removePackEntry, writePackTextAtomic } from "../files";
import { headRevision, type GitAuthor, withPacksLock } from "../git";
import type { StudioIdentity } from "../identity";
import { commitPackChange, readPackMeta } from "../packs";
import { assertPackId, resolvePackPath } from "../paths";
import { getSessionEntries, resolveSessionPath } from "../../session-reader";
import { listPackChats } from "../chat";
import { exchangeTurns, type TranscriptMessage } from "../tests/transcript";
import { splitContextBlock } from "../user-context";
import { readUsageGrid } from "./grid";
import { type ChatEvaluationState, isBlocking, USAGE_EVALUATIONS_DIR, USAGE_RATINGS, type UsageEvaluation, type UsageRating } from "./types";

// Usage-test evaluations (STUDIO-NOTES §27): a tester rates a whole Chatbot
// conversation on the pack's grid. One file per conversation and tester,
// versioned in the pack, with a copy of the exchange (Pi Web's sessions live
// outside the pack) and of the labels it was rated on.

const TEXT_MAX = 4000;
const NOTE_MAX = 500;
const TURN_USER_MAX = 5000;
const TURN_ANSWER_MAX = 30_000;

/** A login as a file name: letters, digits, `.`, `_`, `-`. */
function evaluatorFile(id: string): string {
  return `${id.replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 64) || "inconnu"}.json`;
}

function assertSessionId(value: unknown): string {
  if (typeof value !== "string" || !/^[A-Za-z0-9-]{8,80}$/.test(value)) throw new StudioError("invalidRequest", 400);
  return value;
}

function evaluationRel(sessionId: string, evaluator: string): string {
  return `${USAGE_EVALUATIONS_DIR}/${sessionId}/${evaluatorFile(evaluator)}`;
}

const clean = (value: unknown, max: number) => (typeof value === "string" ? value.replace(/\r\n?/g, "\n").trim().slice(0, max) : "");

/** The conversation as it is now: its exchange, the models that answered, the context sent. */
function snapshotConversation(sessionFile: string | null): Pick<UsageEvaluation, "exchange" | "models" | "context"> {
  if (!sessionFile) return { exchange: [], models: [] };
  const entries = getSessionEntries(sessionFile);
  const messages = entries.filter((entry) => entry.type === "message").map((entry) => (entry as unknown as { message: TranscriptMessage & { provider?: string; model?: string } }).message);
  const models: string[] = [];
  for (const message of messages) {
    if (message.role === "assistant" && message.provider && message.model) {
      const name = `${message.provider}/${message.model}`;
      if (!models.includes(name)) models.push(name);
    }
  }
  const turns = exchangeTurns(messages);
  let context: string | undefined;
  const exchange = turns.map((turn, index) => {
    const split = splitContextBlock(turn.user);
    if (index === 0 && split.context) context = split.context;
    return { user: split.message.slice(0, TURN_USER_MAX), answer: turn.answer.slice(0, TURN_ANSWER_MAX) };
  });
  return { exchange, models, ...(context ? { context } : {}) };
}

function parse(text: string | undefined): UsageEvaluation | null {
  if (text === undefined) return null;
  try {
    const data = JSON.parse(text) as UsageEvaluation;
    return data && typeof data.sessionId === "string" && Array.isArray(data.ratings) ? data : null;
  } catch {
    return null;
  }
}

/** Every evaluation of the pack, newest first. */
export function listUsageEvaluations(packId: string): UsageEvaluation[] {
  const id = assertPackId(packId);
  readPackMeta(id);
  const evaluations: UsageEvaluation[] = [];
  let sessions: string[];
  try {
    sessions = readdirSync(resolvePackPath(id, USAGE_EVALUATIONS_DIR));
  } catch {
    return [];
  }
  for (const session of sessions) {
    if (!/^[A-Za-z0-9-]{8,80}$/.test(session)) continue;
    let files: string[];
    try {
      files = readdirSync(resolvePackPath(id, `${USAGE_EVALUATIONS_DIR}/${session}`)).filter((name) => name.endsWith(".json"));
    } catch {
      continue;
    }
    for (const file of files) {
      const evaluation = parse(readPackText(resolvePackPath(id, `${USAGE_EVALUATIONS_DIR}/${session}/${file}`)));
      if (evaluation) evaluations.push(evaluation);
    }
  }
  return evaluations.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/** Per conversation: how many evaluations, any blocking, and whether `evaluator` made one. */
export function chatEvaluationStates(packId: string, evaluator: string): Record<string, ChatEvaluationState> {
  const states: Record<string, ChatEvaluationState> = {};
  for (const evaluation of listUsageEvaluations(packId)) {
    const state = states[evaluation.sessionId] ?? { count: 0, blocking: false, mine: false };
    state.count++;
    state.blocking ||= isBlocking(evaluation);
    state.mine ||= evaluation.evaluator === evaluator;
    states[evaluation.sessionId] = state;
  }
  return states;
}

export interface UsageEvaluationInput {
  sessionId?: unknown;
  ratings?: unknown;
  anomalies?: unknown;
  positives?: unknown;
  issues?: unknown;
  improvements?: unknown;
}

/**
 * Saves the evaluator's evaluation of one of the pack's conversations (a new
 * one, or theirs again), with a fresh copy of the exchange; one version.
 */
export async function saveUsageEvaluation(packId: string, input: UsageEvaluationInput, evaluator: StudioIdentity): Promise<UsageEvaluation> {
  const id = assertPackId(packId);
  const sessionId = assertSessionId(input.sessionId);
  const chat = (await listPackChats(id)).find((item) => item.id === sessionId);
  if (!chat) throw new StudioError("chatNotFound", 404);
  const { grid, version } = readUsageGrid(id);

  const wanted = input.ratings && typeof input.ratings === "object" ? input.ratings as Record<string, unknown> : {};
  const ratings = grid.criteria.map((criterion) => {
    const value = wanted[criterion.id];
    if (value !== null && value !== undefined && !(USAGE_RATINGS as readonly unknown[]).includes(value)) throw new StudioError("invalidRequest", 400);
    return { id: criterion.id, label: criterion.label, rating: (value ?? null) as UsageRating | null };
  });
  const anomalyInput = Array.isArray(input.anomalies) ? input.anomalies as { id?: unknown; note?: unknown }[] : [];
  const anomalies = grid.anomalies.flatMap((anomaly) => {
    const found = anomalyInput.find((item) => item && item.id === anomaly.id);
    return found ? [{ id: anomaly.id, label: anomaly.label, note: clean(found.note, NOTE_MAX) }] : [];
  });
  const positives = clean(input.positives, TEXT_MAX);
  const issues = clean(input.issues, TEXT_MAX);
  const improvements = clean(input.improvements, TEXT_MAX);
  if (!ratings.some((item) => item.rating) && !anomalies.length && !positives && !issues && !improvements) {
    throw new StudioError("usageEvaluationEmpty", 400);
  }

  const rel = evaluationRel(sessionId, evaluator.id);
  const snapshot = snapshotConversation(await resolveSessionPath(sessionId));
  if (!snapshot.exchange.length) throw new StudioError("usageConversationEmpty", 409);
  const revision = await headRevision();
  return withPacksLock(async () => {
    const previous = parse(readPackText(resolvePackPath(id, rel)));
    const now = new Date().toISOString();
    const evaluation: UsageEvaluation = {
      sessionId,
      conversation: chat.name,
      evaluator: evaluator.id,
      evaluatorName: evaluator.name,
      createdAt: previous?.createdAt ?? now,
      updatedAt: now,
      packCommit: revision ? revision.slice(0, 7) : "",
      gridVersion: version,
      ...snapshot,
      ratings,
      anomalies,
      positives,
      issues,
      improvements,
    };
    writePackTextAtomic(resolvePackPath(id, rel), `${JSON.stringify(evaluation, null, 2)}\n`);
    await commitPackChange(id, [rel], { kind: "usage-evaluation", conversation: chat.name, blocking: isBlocking(evaluation) }, evaluator);
    return evaluation;
  });
}

/** The evaluations of one conversation (each tester's). */
export function conversationEvaluations(packId: string, sessionIdInput: unknown): UsageEvaluation[] {
  const sessionId = assertSessionId(sessionIdInput);
  return listUsageEvaluations(packId).filter((evaluation) => evaluation.sessionId === sessionId);
}

/** Removes the evaluator's own evaluation of a conversation; one version. */
export async function deleteUsageEvaluation(packId: string, sessionIdInput: unknown, evaluator: GitAuthor & { id: string }): Promise<void> {
  const id = assertPackId(packId);
  const sessionId = assertSessionId(sessionIdInput);
  const rel = evaluationRel(sessionId, evaluator.id);
  const previous = parse(readPackText(resolvePackPath(id, rel)));
  if (!previous) throw new StudioError("usageEvaluationNotFound", 404);
  await withPacksLock(async () => {
    removePackEntry(resolvePackPath(id, rel));
    await commitPackChange(id, [rel], { kind: "delete-usage-evaluation", conversation: previous.conversation }, evaluator);
  });
}
