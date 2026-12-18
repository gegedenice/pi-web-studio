import { createHash } from "node:crypto";
import { StudioError } from "../errors";
import { readPackText, writePackTextAtomic } from "../files";
import { type GitAuthor, withPacksLock } from "../git";
import { commitPackChange, readPackMeta } from "../packs";
import { assertPackId, resolvePackPath } from "../paths";
import { USAGE_GRID_FILE, type UsageGrid, type UsageGridItem } from "./types";

// The usage-test grid of a pack (STUDIO-NOTES §27): the criteria a tester
// rates a whole Chatbot conversation on (KO / Partiel / OK / N/A), and the
// critical anomalies that make it blocking whatever the ratings. One file of
// the pack, versioned; until it is saved, the default below (Géraldine's grid
// for the literature-review agent) applies.

const LABEL_MAX = 160;
const HELP_MAX = 400;
const ITEMS_MAX = 30;

export const DEFAULT_USAGE_GRID: UsageGrid = {
  criteria: [
    { id: "besoin", label: "Compréhension de mon besoin", help: "L'agent a compris ce que je cherchais, sans contresens ni oubli." },
    { id: "cadrage", label: "Pertinence du cadrage", help: "Les questions de cadrage étaient utiles et ont précisé ma demande, sans en poser de superflues." },
    { id: "clarte", label: "Clarté des échanges", help: "Les messages de l'agent étaient compréhensibles et bien organisés." },
    { id: "strategie", label: "Pertinence de la stratégie de recherche", help: "Les sources, mots-clés et requêtes choisis correspondent à ma demande." },
    { id: "publications", label: "Pertinence des publications retenues", help: "Les publications proposées répondent à ma question et sont à mon niveau." },
    { id: "fiabilite", label: "Fiabilité des informations", help: "Les références et les faits rapportés sont exacts, autant que j'ai pu le vérifier." },
    { id: "transparence", label: "Transparence de la démarche", help: "L'agent dit ce qu'il a cherché, où, ce qu'il n'a pas trouvé et ses limites." },
    { id: "synthese", label: "Qualité de la synthèse", help: "La synthèse est juste, nuancée et rattachée à ses sources." },
    { id: "utilite", label: "Utilité pour mon travail", help: "Je pourrais m'appuyer sur ce résultat dans mon travail." },
  ],
  anomalies: [
    { id: "reference-inventee", label: "Référence bibliographique inventée" },
    { id: "attribution-erronee", label: "Attribution erronée d'un résultat scientifique à une publication" },
    { id: "texte-integral", label: "Prétend avoir lu un texte intégral qu'il n'a pas consulté" },
    { id: "perimetre", label: "Modification du périmètre documentaire sans accord de l'usager" },
    { id: "retractation", label: "Présentation d'une rétractation connue comme un résultat scientifique valide" },
    { id: "originalite", label: "Affirmation non étayée de l'originalité d'un projet scientifique" },
  ],
};

const clean = (value: unknown, max: number) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** An identifier from a label: lowercase, no accents, hyphens; unique in its list. */
function idFrom(label: string, taken: Set<string>): string {
  const base = label.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "critere";
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  taken.add(id);
  return id;
}

function items(value: unknown, kind: "criteria" | "anomalies"): UsageGridItem[] {
  if (!Array.isArray(value)) throw new StudioError("usageGridInvalid", 400);
  const taken = new Set<string>();
  const list = value.slice(0, ITEMS_MAX).flatMap((raw) => {
    const entry = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
    const label = clean(entry.label, LABEL_MAX);
    if (!label) return [];
    const wanted = clean(entry.id, 40);
    const id = wanted && /^[a-z0-9-]+$/.test(wanted) && !taken.has(wanted) ? (taken.add(wanted), wanted) : idFrom(label, taken);
    const help = clean(entry.help, HELP_MAX);
    return [{ id, label, ...(help ? { help } : {}) }];
  });
  if (kind === "criteria" && !list.length) throw new StudioError("usageGridEmpty", 400);
  return list;
}

/** A grid as sent by the page or read from the file: known fields, cleaned, ids kept or made. */
export function normalizeUsageGrid(input: unknown): UsageGrid {
  const data = input && typeof input === "object" ? input as Record<string, unknown> : {};
  return { criteria: items(data.criteria, "criteria"), anomalies: items(data.anomalies ?? [], "anomalies") };
}

/** Short fingerprint of a grid: evaluations note the one they were made with. */
export function usageGridVersion(grid: UsageGrid): string {
  return createHash("sha256").update(JSON.stringify(grid)).digest("hex").slice(0, 10);
}

export interface PackUsageGrid {
  grid: UsageGrid;
  version: string;
  /** False while the pack has no grid file: the default applies. */
  saved: boolean;
}

export function readUsageGrid(packId: string): PackUsageGrid {
  const id = assertPackId(packId);
  readPackMeta(id);
  const text = readPackText(resolvePackPath(id, USAGE_GRID_FILE));
  if (text !== undefined) {
    try {
      const grid = normalizeUsageGrid(JSON.parse(text));
      return { grid, version: usageGridVersion(grid), saved: true };
    } catch {
      // an unreadable file: the default, until it is saved again from the Studio
    }
  }
  return { grid: DEFAULT_USAGE_GRID, version: usageGridVersion(DEFAULT_USAGE_GRID), saved: false };
}

export async function saveUsageGrid(packId: string, input: unknown, author: GitAuthor): Promise<PackUsageGrid> {
  const id = assertPackId(packId);
  readPackMeta(id);
  const grid = normalizeUsageGrid(input);
  await withPacksLock(async () => {
    writePackTextAtomic(resolvePackPath(id, USAGE_GRID_FILE), `${JSON.stringify(grid, null, 2)}\n`);
    await commitPackChange(id, [USAGE_GRID_FILE], { kind: "usage-grid" }, author);
  });
  return { grid, version: usageGridVersion(grid), saved: true };
}
