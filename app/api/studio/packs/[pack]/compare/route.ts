import { readPackMeta } from "@/lib/studio/packs";
import { searchParam, studioHandle } from "@/lib/studio/route";
import { compareRuns } from "@/lib/studio/tests/compare";
import { currentSuiteCases } from "@/lib/studio/tests/current-cases";
import { personName } from "@/lib/studio/identity";
import { readRuns } from "@/lib/studio/tests/runs";
import { listSuites } from "@/lib/studio/tests/suites";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ pack: string }> };

// GET …/compare?suite=<suite> — cases × campaigns with their verdicts.
export async function GET(req: Request, { params }: Params) {
  const { pack } = await params;
  return studioHandle(async () => {
    readPackMeta(pack);
    const titles = Object.fromEntries(listSuites(pack).map((suite) => [suite.name, suite.titre]));
    const comparison = compareRuns(await readRuns(pack), searchParam(req, "suite"), currentSuiteCases(pack));
    const columns = comparison.columns.map((column) => ({ ...column, startedByName: personName(column.startedBy) }));
    return { comparison: { ...comparison, columns, titles } };
  });
}
