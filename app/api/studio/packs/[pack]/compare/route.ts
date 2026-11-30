import { readPackMeta } from "@/lib/studio/packs";
import { identityOf, readJsonBody, searchParam, studioHandle } from "@/lib/studio/route";
import { StudioError } from "@/lib/studio/errors";
import { compareGroup } from "@/lib/studio/tests/compare";
import { currentSuiteCases } from "@/lib/studio/tests/current-cases";
import { personName } from "@/lib/studio/identity";
import { readRuns } from "@/lib/studio/tests/runs";
import { listSuites } from "@/lib/studio/tests/suites";
import { createSynthesis, deleteSynthesis, listSyntheses } from "@/lib/studio/tests/synthesis";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ pack: string }> };

// GET …/compare?group=<suites joined by +>&all=1 — one campaign across its models
// (latest run per model unless all=1), with its AI syntheses (STUDIO-NOTES §24).
export async function GET(req: Request, { params }: Params) {
  const { pack } = await params;
  return studioHandle(async () => {
    readPackMeta(pack);
    const titles = Object.fromEntries(listSuites(pack).map((suite) => [suite.name, suite.titre]));
    const runs = await readRuns(pack);
    const current = currentSuiteCases(pack);
    const comparison = compareGroup(runs, searchParam(req, "group"), { all: searchParam(req, "all") === "1", current });
    const columns = comparison.columns.map((column) => ({ ...column, startedByName: personName(column.startedBy) }));
    const syntheses = comparison.group ? listSyntheses(pack, comparison.group, runs, current) : [];
    return { comparison: { ...comparison, columns, titles }, syntheses };
  });
}

// POST …/compare { action: "synthesize", group, all? } — « ✦ Synthèse IA », answered when written.
export async function POST(req: Request, { params }: Params) {
  const { pack } = await params;
  return studioHandle(async () => {
    const body = await readJsonBody(req);
    if (body.action !== "synthesize") throw new StudioError("invalidRequest", 400);
    return { synthesis: await createSynthesis(pack, body.group, { all: body.all === true }, identityOf(req)) };
  });
}

// DELETE …/compare?synthesis=<id> — removes one synthesis (one version).
export async function DELETE(req: Request, { params }: Params) {
  const { pack } = await params;
  return studioHandle(async () => {
    await deleteSynthesis(pack, searchParam(req, "synthesis"), identityOf(req));
    return { deleted: true };
  });
}
