import { closeSync, existsSync, lstatSync, openSync, readdirSync, readSync } from "node:fs";
import { join } from "node:path";
import { StudioError } from "./errors";
import { readPackText } from "./files";
import { readPackMeta } from "./packs";
import { assertPackId, resolvePackPath, splitRelativePath } from "./paths";

// The pack's Pi extensions (`.pi/extensions/`), read-only (STUDIO-NOTES §26).
// Pi loads, from a trusted project, every direct .ts/.js file there and every
// folder holding an index.ts/index.js; the Studio lists them as pi would,
// shows their files, and points out from the code what matters for the pack:
// dialogs a test cannot answer, npm dependencies the packs repository does not
// keep (node_modules/ is ignored), keys written in the code. It never runs
// them, and never writes there: an extension is edited outside the Studio and
// saved with « Modifié en dehors du Studio ».

export const EXTENSIONS_DIR = ".pi/extensions";
const ENTRY = /\.(ts|js|mjs|cjs|mts|cts)$/i;
const INDEX_FILES = ["index.ts", "index.js", "index.mjs", "index.cjs", "index.mts", "index.cts"];
const MAX_FILES = 200;
const MAX_DEPTH = 8;
const SCAN_MAX_BYTES = 512 * 1024;
const READ_MAX_BYTES = 1024 * 1024;

export type ExtensionNote = "uiDialogs" | "npmDependencies" | "inlineSecret" | "notLoaded";

export interface ExtensionFile {
  /** Relative to `.pi/extensions/`. */
  path: string;
  size: number;
  text: boolean;
}

export interface PackExtension {
  /** The file or folder name under `.pi/extensions/`. */
  name: string;
  kind: "file" | "folder";
  /** Pi loads it: a code file, or a folder with an index file. */
  loaded: boolean;
  /** The file pi starts from, relative to `.pi/extensions/`. */
  entry?: string;
  files: ExtensionFile[];
  /** From the code, not by running it: `registerTool({ name: … })`. */
  tools: string[];
  /** `registerCommand("name", …)`. */
  commands: string[];
  notes: ExtensionNote[];
}

function isText(absPath: string, size: number): boolean {
  if (size > READ_MAX_BYTES) return false;
  const fd = openSync(absPath, "r");
  try {
    const sample = Buffer.alloc(Math.min(size, 8192));
    const read = readSync(fd, sample, 0, sample.length, 0);
    const head = sample.subarray(0, read);
    return !head.includes(0) && !head.toString("utf8").includes("�");
  } finally {
    closeSync(fd);
  }
}

/** Files under `dir` (no links, no node_modules), relative to `base`. */
function walk(dir: string, base: string, depth = 0, out: ExtensionFile[] = []): ExtensionFile[] {
  if (depth > MAX_DEPTH || out.length >= MAX_FILES) return out;
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (out.length >= MAX_FILES) break;
    if (entry.isSymbolicLink() || entry.name === "node_modules" || entry.name === ".git") continue;
    const abs = join(dir, entry.name);
    const rel = base ? `${base}/${entry.name}` : entry.name;
    if (entry.isDirectory()) walk(abs, rel, depth + 1, out);
    else if (entry.isFile()) {
      const size = lstatSync(abs).size;
      out.push({ path: rel, size, text: isText(abs, size) });
    }
  }
  return out;
}

const UI_DIALOG = /\bui\s*\.\s*(confirm|select|input|editor|custom)\s*\(/;
const SECRET = /\b(sk-[A-Za-z0-9_-]{16,}|hf_[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|xox[bp]-[A-Za-z0-9-]{20,})\b|(api[_-]?key|token|secret|password)\s*[:=]\s*["'`][^"'`$\s]{16,}["'`]/i;
const TOOL_NAME = /registerTool\s*\(\s*\{[\s\S]{0,400}?\bname\s*:\s*["'`]([\w.:-]+)["'`]/g;
const COMMAND_NAME = /registerCommand\s*\(\s*["'`]([\w.:-]+)["'`]/g;

/** What the extension's code says, read as text: tools, commands, and the notes worth showing. */
function scan(packId: string, extension: PackExtension): void {
  const notes = new Set<ExtensionNote>();
  const tools = new Set<string>();
  const commands = new Set<string>();
  for (const file of extension.files) {
    if (!file.text || file.size > SCAN_MAX_BYTES) continue;
    const content = readPackText(resolvePackPath(packId, `${EXTENSIONS_DIR}/${file.path}`)) ?? "";
    if (file.path.endsWith("package.json")) {
      try {
        const data = JSON.parse(content) as { dependencies?: Record<string, unknown> };
        if (data.dependencies && Object.keys(data.dependencies).length) notes.add("npmDependencies");
      } catch {
        // not ours to validate
      }
      continue;
    }
    if (!ENTRY.test(file.path)) continue;
    if (UI_DIALOG.test(content)) notes.add("uiDialogs");
    if (SECRET.test(content)) notes.add("inlineSecret");
    for (const match of content.matchAll(TOOL_NAME)) tools.add(match[1]);
    for (const match of content.matchAll(COMMAND_NAME)) commands.add(match[1]);
  }
  if (!extension.loaded) notes.add("notLoaded");
  extension.tools = [...tools];
  extension.commands = [...commands];
  extension.notes = [...notes];
}

/** The pack's extensions as pi would load them; an empty list without `.pi/extensions/`. */
export function listExtensions(packId: string): PackExtension[] {
  const id = assertPackId(packId);
  readPackMeta(id);
  const dir = resolvePackPath(id, EXTENSIONS_DIR);
  if (!existsSync(dir)) return [];
  const extensions: PackExtension[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.isSymbolicLink() || entry.name.startsWith(".")) continue;
    if (entry.isFile()) {
      const size = lstatSync(join(dir, entry.name)).size;
      const loaded = ENTRY.test(entry.name) && !/\.d\.[mc]?ts$/i.test(entry.name);
      extensions.push({
        name: entry.name,
        kind: "file",
        loaded,
        ...(loaded ? { entry: entry.name } : {}),
        files: [{ path: entry.name, size, text: isText(join(dir, entry.name), size) }],
        tools: [],
        commands: [],
        notes: [],
      });
    } else if (entry.isDirectory() && entry.name !== "node_modules") {
      const files = walk(join(dir, entry.name), entry.name);
      const index = INDEX_FILES.find((name) => files.some((file) => file.path === `${entry.name}/${name}`));
      extensions.push({ name: entry.name, kind: "folder", loaded: Boolean(index), ...(index ? { entry: `${entry.name}/${index}` } : {}), files, tools: [], commands: [], notes: [] });
    }
  }
  for (const extension of extensions) scan(id, extension);
  return extensions;
}

/** One file of an extension, as text (read-only). */
export function readExtensionFile(packId: string, relPath: unknown): { path: string; content: string } {
  const id = assertPackId(packId);
  readPackMeta(id);
  if (typeof relPath !== "string" || !relPath) throw new StudioError("invalidRequest", 400);
  const segments = splitRelativePath(relPath);
  if (segments.includes("node_modules")) throw new StudioError("invalidPath", 400);
  const abs = resolvePackPath(id, `${EXTENSIONS_DIR}/${relPath}`);
  let stats;
  try {
    stats = lstatSync(abs);
  } catch {
    throw new StudioError("fileNotFound", 404, { path: relPath });
  }
  if (!stats.isFile()) throw new StudioError("notAFile", 400);
  if (!isText(abs, stats.size)) throw new StudioError("fileBinary", 415);
  return { path: relPath, content: readPackText(abs) ?? "" };
}
