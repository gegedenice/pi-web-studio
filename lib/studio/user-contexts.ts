import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { serializeByKey } from "../key-serializer";
import { getStudioConfig } from "./config";
import { normalizeUserContext, type UserContext } from "./user-context";

// « Mon contexte » (spec S1, STUDIO-NOTES §25.4): each person's context, kept
// on the server so it follows them from one session (and one browser) to the
// next. One private file next to Pi's own settings (a persisted volume), never
// in the packs repository: it describes the person, not a pack.

const FILE = "studio-user-contexts.json";
const LOCK = Symbol.for("pi-studio:user-contexts");

export interface StoredUserContext {
  context: UserContext;
  /** When it last changed; the chat sends the block again after a change. */
  updatedAt: string | null;
}

function filePath(): string {
  return join(getStudioConfig().agentDir, FILE);
}

function readAll(): Record<string, StoredUserContext> {
  try {
    const data: unknown = JSON.parse(readFileSync(filePath(), "utf8"));
    return data && typeof data === "object" && !Array.isArray(data) ? data as Record<string, StoredUserContext> : {};
  } catch {
    return {};
  }
}

export function readUserContext(userId: string): StoredUserContext {
  const stored = readAll()[userId];
  return stored ? { context: normalizeUserContext(stored.context), updatedAt: typeof stored.updatedAt === "string" ? stored.updatedAt : null } : { context: {}, updatedAt: null };
}

/** Saves the person's context (cleaned: known fields, no `<` or `>`); private file, 0600. */
export function saveUserContext(userId: string, input: unknown): Promise<StoredUserContext> {
  return serializeByKey(LOCK, "all", async () => {
    const all = readAll();
    const stored: StoredUserContext = { context: normalizeUserContext(input), updatedAt: new Date().toISOString() };
    all[userId] = stored;
    const path = filePath();
    mkdirSync(dirname(path), { recursive: true });
    const temp = `${path}.${randomBytes(6).toString("hex")}.tmp`;
    try {
      writeFileSync(temp, `${JSON.stringify(all, null, 2)}\n`, { encoding: "utf8", mode: 0o600, flag: "wx" });
      renameSync(temp, path);
    } catch (error) {
      rmSync(temp, { force: true });
      throw error;
    }
    return stored;
  });
}
