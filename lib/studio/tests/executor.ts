import type { RunToolCall } from "./run-types";
import type { TranscriptMessage } from "./transcript";

// What runs one test case. The campaign runner only knows this interface:
// pi-executor.ts runs a real pi-web session; tests inject a fake one (below),
// as STUDIO.md asks for everything that needs a real model.

export interface CaseRequest {
  packId: string;
  packDir: string;
  caseId: string;
  /** The first message, the context block (spec S2) already put before the request. */
  message: string;
  /** The user's next messages (spec S2, `relances`), each sent once the agent's previous turn ended. */
  followUps?: string[];
  model: { provider: string; id: string };
  thinkingLevel?: string;
  tools: string[];
  /** False lifts pi-web's block on MCP tools without readOnlyHint (the pack's choice, Q-L3-1). */
  mcpReadOnly: boolean;
  /** Per turn of the agent. */
  timeoutMs: number;
  /** Aborted when the campaign is stopped. */
  signal: AbortSignal;
  /** The session's name in pi-web's sidebar. */
  sessionName: string;
}

export interface CaseOutcome {
  /** `incomplet`: a turn before the last ended in error or timeout, so the next follow-up was not sent (spec S2). */
  status: "termine" | "erreur" | "timeout" | "incomplet";
  /** Turns of the agent that ended normally, out of 1 + follow-ups. */
  turnsPlayed?: number;
  /** The exchange turn by turn, when the case has follow-ups (spec S2). */
  exchange?: { user: string; answer: string }[];
  durationMs: number;
  tokens: { input: number; output: number };
  answer: string;
  error?: string;
  toolCalls: RunToolCall[];
  sessionId?: string;
  sessionFile?: string;
  /** The session's messages, for the transcript. */
  messages: TranscriptMessage[];
}

export interface CaseExecutor {
  run(request: CaseRequest): Promise<CaseOutcome>;
}

export interface FakeCaseScript {
  answer?: string;
  delayMs?: number;
  /** The case never answers: it ends by timeout (or when stopped). */
  hang?: boolean;
  fail?: string;
  toolCalls?: RunToolCall[];
  /** Spec S2: the turn (0 = the request) that fails; later follow-ups are not sent. */
  failTurn?: number;
}

/** An executor for tests: per case id, an answer, a delay, a failure or a hang. */
export function createFakeExecutor(scripts: Record<string, FakeCaseScript> = {}, calls: CaseRequest[] = []): CaseExecutor {
  return {
    async run(request) {
      calls.push(request);
      const script = scripts[request.caseId] ?? {};
      const started = Date.now();
      const wait = script.hang ? request.timeoutMs : script.delayMs ?? 0;
      const stopped = await new Promise<boolean>((resolve) => {
        const timer = setTimeout(() => resolve(false), wait);
        request.signal.addEventListener("abort", () => { clearTimeout(timer); resolve(true); }, { once: true });
      });
      const durationMs = Date.now() - started;
      const messages: TranscriptMessage[] = [{ role: "user", content: request.message }];
      if (stopped) return { status: "erreur", error: "stopped", durationMs, tokens: { input: 0, output: 0 }, answer: "", toolCalls: [], messages };
      if (script.hang) return { status: "timeout", error: "timeout", durationMs, tokens: { input: 0, output: 0 }, answer: "", toolCalls: [], messages };
      if (script.fail) return { status: "erreur", error: script.fail, durationMs, tokens: { input: 10, output: 0 }, answer: "", toolCalls: [], messages };
      // Spec S2: one turn per message; a failing turn keeps the next follow-ups from being sent.
      const turns = [request.message, ...(request.followUps ?? [])];
      const exchange: { user: string; answer: string }[] = [];
      let answer = "";
      for (const [index, text] of turns.entries()) {
        if (index > 0) messages.push({ role: "user", content: text });
        if (script.failTurn === index) {
          messages.push({ role: "assistant", content: [], stopReason: "error", errorMessage: "429 Token limit per minute exceeded." });
          exchange.push({ user: text, answer: "" });
          const early = index < turns.length - 1;
          return {
            status: early ? "incomplet" : "erreur",
            error: "429 Token limit per minute exceeded.",
            turnsPlayed: index,
            ...(turns.length > 1 ? { exchange } : {}),
            durationMs, tokens: { input: 10, output: 0 }, answer, toolCalls: [], messages,
          };
        }
        answer = index === turns.length - 1 && script.answer ? script.answer : `Réponse de ${request.model.id} à ${request.caseId}${index ? ` (tour ${index + 1})` : ""}`;
        messages.push({ role: "assistant", content: [{ type: "text", text: answer }], stopReason: "stop" });
        exchange.push({ user: text, answer });
      }
      return {
        status: "termine",
        turnsPlayed: turns.length,
        ...(turns.length > 1 ? { exchange } : {}),
        durationMs,
        tokens: { input: 100, output: 20 },
        answer,
        toolCalls: script.toolCalls ?? [],
        sessionId: `fake-${request.caseId}`,
        messages,
      };
    },
  };
}
