// Types shared by the Studio's API routes and its pages. No Node imports:
// client components import this file.

export const PACK_STATUSES = ["en-conception", "en-test", "valide", "archive"] as const;
export type PackStatus = (typeof PACK_STATUSES)[number];
/** pi's coding tools a pack may give its test sessions (MCP tools come on top). */
export const TEST_TOOL_NAMES = ["read", "grep", "find", "ls", "bash", "edit", "write"] as const;
/** Tools that reach outside the pack folder: the configuration warns about them (STUDIO-NOTES Q-L2-2). */
export const WIDE_TEST_TOOLS = ["bash", "ls", "find"] as const;

/** `.studio/pack.json`, written by the Studio only. */
export interface PackMeta {
  id: string;
  title: string;
  description: string;
  status: PackStatus;
  version: string;
  owners: string[];
  createdAt: string;
  /** Lot 2: the tools test sessions get (pi's coding tools); `["read"]` when absent. */
  /**
   * Test sessions: pi's coding tools (default `read`), and `mcpTools: "read-only"`
   * to keep pi-web's rule blocking MCP tools without readOnlyHint (default: all
   * the pack's MCP tools, STUDIO-NOTES Q-L3-1).
   */
  tests?: { tools?: string[]; mcpTools?: "read-only" };
  /**
   * Slugs the pack had before a rename, newest first: its history, deleted
   * skills and published versions (tags `<slug>/v…`) live under those folders
   * in the commits before the rename (STUDIO-NOTES §19.2).
   */
  formerIds?: string[];
}

export interface PackSummary extends PackMeta {
  /** Date of the pack's latest saved version, or null before the first one. */
  updatedAt: string | null;
}

export type JourneyStepState = "todo" | "progress" | "ready" | "later";

export interface PackJourney {
  design: JourneyStepState;
  connect: JourneyStepState;
  evaluate: JourneyStepState;
}

export interface ValidationIssue {
  severity: "error" | "warning";
  /** i18n key suffix under `studio.validation.` */
  code: string;
  /** 1-based line in the file, when the problem has one. */
  line?: number;
  params?: Record<string, string | number>;
}

export interface SkillSummary {
  name: string;
  description: string;
  issues: ValidationIssue[];
}

export interface SkillDocument {
  name: string;
  /** Frontmatter `name` as written; may differ from the folder in a broken file. */
  declaredName: string;
  description: string;
  body: string;
  raw: string;
  hash: string;
  issues: ValidationIssue[];
}

export interface TextDocument {
  path: string;
  content: string;
  /** Empty string when the file does not exist yet. */
  hash: string;
  exists: boolean;
}

export interface HistoryEntry {
  rev: string;
  author: string;
  date: string;
  message: string;
  /** The file's path relative to the pack at that version (file history only). */
  path?: string;
  /** The pack's slug at that version, when it was renamed since (file history only). */
  slug?: string;
  /** Files of the pack this version changed (pack history only). */
  changes?: { status: string; path: string; previousPath?: string }[];
}

export interface DeletedSkill {
  name: string;
  /** The pack's slug when the skill was deleted, when it was renamed since. */
  slug?: string;
  /** The version that deleted it; the skill is restored from the one before. */
  rev: string;
  date: string;
  author: string;
}

export interface ExternalChange {
  path: string;
  kind: "modified" | "added" | "deleted";
}

export interface PackDetails {
  meta: PackMeta;
  updatedAt: string | null;
  journey: PackJourney;
  /** Whether Pi loads the pack's `.pi` resources (project trust). */
  piLoadsProject: boolean;
  promptFiles: { append: boolean; system: boolean };
  /** AGENTS.md and a system prompt file hold text. */
  instructions: { agents: boolean; prompt: boolean };
  defaultModel: { provider: string; modelId: string } | null;
  externalChanges: ExternalChange[];
  skillCount: number;
  /** Entries of `.pi/extensions/` (STUDIO-NOTES §26): the workshop's « Extensions » count. */
  extensionCount: number;
}

export interface StudioIdentityInfo {
  id: string;
  name: string;
  fallback: boolean;
  /** Signed in through the proxy's basic authentication: logging out must make the browser forget it. */
  fromProxy: boolean;
  /** pi-web's own password is on: logging out clears its session cookie. */
  webPassword: boolean;
}

/** Error body of every `/api/studio` route: an i18n key and its parameters. */
export interface StudioErrorBody {
  error: string;
  code: string;
  params?: Record<string, string | number>;
  issues?: ValidationIssue[];
}
