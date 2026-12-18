import { existsSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";

// Spec S3 (STUDIO-NOTES §25.3): for each ```mermaid block of the agent's
// answers, the case file notes « mermaid : rendu » or « mermaid : erreur
// (<message>) », to help judge the test. The check is mermaid's own parser,
// run in a worker thread: without a DOM, mermaid needs DOMPurify's hooks for
// some diagrams (mindmap), so the worker gives it inert ones. That stub stays
// in the worker, away from anything on the server that might sanitize HTML.

export interface MermaidCheck {
  /** `rendu`: mermaid parses it; `erreur`: it does not; `non-verifie`: the check could not run. */
  status: "rendu" | "erreur" | "non-verifie";
  error?: string;
}

const CHECK_TIMEOUT_MS = 20_000;
const ERROR_MAX = 300;
const BLOCK = /```mermaid[ \t]*\r?\n([\s\S]*?)```/g;

/** The ```mermaid blocks of a text, in order. */
export function mermaidBlocks(text: string): string[] {
  return [...text.matchAll(BLOCK)].map((match) => match[1].replace(/\s+$/, ""));
}

const WORKER_SOURCE = `
const { parentPort, workerData } = require("node:worker_threads");
(async () => {
  const { default: DOMPurify } = await import(workerData.dompurify);
  for (const name of ["addHook", "removeHook", "removeHooks", "removeAllHooks"]) if (typeof DOMPurify[name] !== "function") DOMPurify[name] = () => undefined;
  if (typeof DOMPurify.sanitize !== "function") DOMPurify.sanitize = (value) => String(value);
  const { default: mermaid } = await import(workerData.mermaid);
  const results = [];
  for (const code of workerData.blocks) {
    try {
      await mermaid.parse(code);
      results.push({ status: "rendu" });
    } catch (error) {
      results.push({ status: "erreur", error: String(error && error.message || error) });
    }
  }
  parentPort.postMessage(results);
})().catch((error) => parentPort.postMessage({ failed: String(error && error.message || error) }));
`;

function modulePaths(): { mermaid: string; dompurify: string } | null {
  const root = join(process.cwd(), "node_modules");
  const mermaid = join(root, "mermaid/dist/mermaid.core.mjs");
  const dompurify = join(root, "dompurify/dist/purify.es.mjs");
  return existsSync(mermaid) && existsSync(dompurify) ? { mermaid: pathToFileURL(mermaid).href, dompurify: pathToFileURL(dompurify).href } : null;
}

const oneLine = (message: string) => message.replace(/\s+/g, " ").trim().slice(0, ERROR_MAX);

/** Checks each block with mermaid's parser; never throws. */
export async function checkMermaidBlocks(blocks: string[]): Promise<MermaidCheck[]> {
  if (!blocks.length) return [];
  const paths = modulePaths();
  if (!paths) return blocks.map(() => ({ status: "non-verifie" as const }));
  return new Promise((resolve) => {
    const unchecked = () => blocks.map(() => ({ status: "non-verifie" as const }));
    let worker: Worker;
    try {
      worker = new Worker(WORKER_SOURCE, { eval: true, workerData: { ...paths, blocks } });
    } catch {
      resolve(unchecked());
      return;
    }
    const timer = setTimeout(() => { void worker.terminate(); resolve(unchecked()); }, CHECK_TIMEOUT_MS);
    worker.once("message", (message: MermaidCheck[] | { failed: string }) => {
      clearTimeout(timer);
      void worker.terminate();
      resolve(Array.isArray(message)
        ? message.map((item) => (item.status === "erreur" ? { status: "erreur", error: oneLine(item.error ?? "") } : { status: item.status }))
        : unchecked());
    });
    worker.once("error", () => { clearTimeout(timer); resolve(unchecked()); });
  });
}

/** The case file's lines: « mermaid : rendu », « mermaid : erreur (<message>) ». */
export function mermaidLines(checks: MermaidCheck[]): string[] {
  return checks.map((check, index) => `${index + 1}. mermaid : ${check.status === "rendu" ? "rendu" : check.status === "erreur" ? `erreur (${check.error})` : "non vérifié"}`);
}
