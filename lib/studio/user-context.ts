// The user's context (specs S1 and S2, STUDIO-NOTES §25): the « Mon contexte »
// panel of the chat and the `contexte` column of test suites produce the same
// block, put before the message sent to Pi:
//
//   <contexte_usager>
//   Niveau : doctorant ; discipline : histoire contemporaine ; finalité : thèse
//   </contexte_usager>
//
// Empty fields are left out, and nothing at all when every field is empty.
// `<` and `>` are removed from values, so that no field can close the block.
// Client-safe: no Node imports.

export const CONTEXT_LEVELS = [
  "élève ingénieur",
  "master",
  "doctorant",
  "enseignant-chercheur ou chercheur",
  "personnel d'appui",
] as const;
export const CONTEXT_PURPOSES = ["cours ou projet", "mémoire", "thèse", "article", "aide à la décision", "autre"] as const;
export const CONTEXT_LANGUAGES = ["français", "anglais", "autre"] as const;
export const CONTEXT_DETAILS_MAX = 500;
const FIELD_MAX = 300;

export interface UserContext {
  niveau?: string;
  discipline?: string;
  sujet?: string;
  finalite?: string;
  langues?: string[];
  precisions?: string;
}

/** The fields in the block's order, with the label the agent reads. */
const FIELDS: { key: Exclude<keyof UserContext, "langues"> | "langues"; label: string }[] = [
  { key: "niveau", label: "Niveau" },
  { key: "discipline", label: "discipline" },
  { key: "sujet", label: "sujet de travail" },
  { key: "finalite", label: "finalité" },
  { key: "langues", label: "langues lues" },
  { key: "precisions", label: "précisions" },
];

export const CONTEXT_OPEN = "<contexte_usager>";
export const CONTEXT_CLOSE = "</contexte_usager>";

/** A value as it may go in the block: no `<` or `>`, one line, trimmed and bounded. */
export function cleanContextValue(value: unknown, max = FIELD_MAX): string {
  return typeof value === "string" ? value.replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, max) : "";
}

/** A context with only what may be kept: known fields, cleaned. */
export function normalizeUserContext(input: unknown): UserContext {
  const data = input && typeof input === "object" && !Array.isArray(input) ? input as Record<string, unknown> : {};
  const context: UserContext = {};
  for (const key of ["niveau", "discipline", "sujet", "finalite"] as const) {
    const value = cleanContextValue(data[key]);
    if (value) context[key] = value;
  }
  const precisions = cleanContextValue(data.precisions, CONTEXT_DETAILS_MAX);
  if (precisions) context.precisions = precisions;
  const langues = Array.isArray(data.langues) ? [...new Set(data.langues.map((item) => cleanContextValue(item, 60)).filter(Boolean))].slice(0, 6) : [];
  if (langues.length) context.langues = langues;
  return context;
}

/** One line: `Niveau : doctorant ; discipline : … ; finalité : thèse`; empty when nothing is filled in. */
export function contextLine(context: UserContext): string {
  return FIELDS.flatMap(({ key, label }) => {
    const value = key === "langues" ? (context.langues ?? []).join(", ") : context[key] ?? "";
    return value ? [`${label} : ${value}`] : [];
  }).join(" ; ");
}

/** The block put before the message; empty when the context is empty. */
export function contextBlock(context: UserContext): string {
  const line = contextLine(context);
  return line ? `${CONTEXT_OPEN}\n${line}\n${CONTEXT_CLOSE}` : "";
}

/** The message as sent to Pi: the block, a blank line, then the message (the message alone without context). */
export function withContext(message: string, context: UserContext): string {
  const block = contextBlock(context);
  return block ? `${block}\n\n${message}` : message;
}

const KEY_ALIASES: Record<string, keyof UserContext> = {
  niveau: "niveau",
  discipline: "discipline",
  sujet: "sujet",
  "sujet de travail": "sujet",
  finalite: "finalite",
  langues: "langues",
  "langues lues": "langues",
  langue: "langues",
  precisions: "precisions",
  precision: "precisions",
};

const fold = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/**
 * A test case's `contexte` cell (spec S2): `niveau: doctorant; discipline: histoire; finalité: thèse`.
 * Keys ignore case and accents; `langues` takes a comma-separated list; an unknown key is kept in `précisions`.
 */
export function parseContextCell(cell: string | undefined): UserContext {
  const data: Record<string, unknown> = {};
  const extra: string[] = [];
  for (const part of (cell ?? "").split(";")) {
    const colon = part.indexOf(":");
    if (colon < 0) {
      if (part.trim()) extra.push(part.trim());
      continue;
    }
    const rawKey = part.slice(0, colon);
    const value = part.slice(colon + 1).trim();
    const key = KEY_ALIASES[fold(rawKey)];
    if (!value) continue;
    if (key === "langues") data.langues = value.split(",").map((item) => item.trim());
    else if (key) data[key] = value;
    else extra.push(`${rawKey.trim()} : ${value}`);
  }
  if (extra.length) data.precisions = [data.precisions, ...extra].filter(Boolean).join(" ; ");
  return normalizeUserContext(data);
}

/**
 * A user message split into its context block (if it starts with one) and the
 * text the person typed: the chat shows « contexte joint » instead of the block.
 */
export function splitContextBlock(text: string): { context: string | null; message: string } {
  if (!text.startsWith(CONTEXT_OPEN)) return { context: null, message: text };
  const end = text.indexOf(CONTEXT_CLOSE);
  if (end < 0) return { context: null, message: text };
  return {
    context: text.slice(CONTEXT_OPEN.length, end).trim(),
    message: text.slice(end + CONTEXT_CLOSE.length).replace(/^\s*\n/, "").replace(/^\n/, ""),
  };
}
