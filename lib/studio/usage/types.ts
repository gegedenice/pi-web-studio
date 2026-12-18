// Usage tests (STUDIO-NOTES §27), shared by the server and the pages: no Node imports.

export const USAGE_DIR = ".studio/usage";
export const USAGE_GRID_FILE = `${USAGE_DIR}/grid.json`;
export const USAGE_EVALUATIONS_DIR = `${USAGE_DIR}/evaluations`;

export interface UsageGridItem {
  id: string;
  label: string;
  /** Shown on hover, for testers who are not technical. */
  help?: string;
}

export interface UsageGrid {
  criteria: UsageGridItem[];
  /** Critical anomalies: one is enough to make the conversation blocking. */
  anomalies: UsageGridItem[];
}

export const USAGE_RATINGS = ["ko", "partiel", "ok", "na"] as const;
export type UsageRating = (typeof USAGE_RATINGS)[number];

export interface UsageEvaluation {
  sessionId: string;
  /** The conversation's name in the Chatbot (without « [chat] »). */
  conversation: string;
  evaluator: string;
  evaluatorName: string;
  createdAt: string;
  updatedAt: string;
  /** The pack's version when it was last saved. */
  packCommit: string;
  gridVersion: string;
  /** provider/model of the agent's answers, in order of first use. */
  models: string[];
  /** « Mon contexte » sent with the conversation, if any. */
  context?: string;
  /** The exchange as it was when evaluated: Pi Web's sessions live outside the pack and can be deleted. */
  exchange: { user: string; answer: string }[];
  /** Each criterion with the label it had: readable even after the grid changes. */
  ratings: { id: string; label: string; rating: UsageRating | null }[];
  anomalies: { id: string; label: string; note: string }[];
  positives: string;
  issues: string;
  improvements: string;
}

/** One critical anomaly is enough, whatever the ratings. */
export function isBlocking(evaluation: Pick<UsageEvaluation, "anomalies">): boolean {
  return evaluation.anomalies.length > 0;
}

/** A conversation's evaluation state, for the Chatbot's list. */
export interface ChatEvaluationState {
  count: number;
  blocking: boolean;
  /** The person signed in has evaluated it. */
  mine: boolean;
}
