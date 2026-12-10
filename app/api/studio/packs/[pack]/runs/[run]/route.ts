import { StudioError } from "@/lib/studio/errors";
import { personName } from "@/lib/studio/identity";
import { identityOf, readJsonBody, searchParam, studioHandle } from "@/lib/studio/route";
import { piExecutor } from "@/lib/studio/tests/pi-executor";
import { changedExpectations, currentSuiteCases, missingCases } from "@/lib/studio/tests/current-cases";
import { judgeCampaign, judgeCase, judgingProgress } from "@/lib/studio/tests/judge";
import { campaignIsActive, retryCases, stopCampaign } from "@/lib/studio/tests/runner";
import { deleteRun, readRun, saveVerdicts } from "@/lib/studio/tests/runs";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ pack: string; run: string }> };

// GET …/runs/<run> — the campaign, polled every 2 s while it runs; `currentExpected`:
// the expected answers edited in tests/ since the campaign ran them (STUDIO-NOTES §23).
export async function GET(_req: Request, { params }: Params) {
  const { pack, run } = await params;
  return studioHandle(async () => {
    const file = await readRun(pack, run);
    return { run: file, startedByName: personName(file.startedBy), active: campaignIsActive(pack, file.runId), judging: judgingProgress(pack, file.runId), currentExpected: changedExpectations(file, currentSuiteCases(pack)), missingCases: missingCases(pack, file) };
  });
}

// POST …/runs/<run> { action: "stop" } | { action: "retry", cases: ["suite/id", …] | "failed" }
//   | { action: "judge", case: "suite/id" } | { action: "judge-all" }
// « Relancer »: the cases run again in this campaign (STUDIO-NOTES §21).
// « Demander l'avis de l'IA »: one case, answered when the judge has spoken;
// every case without an opinion, in the background (STUDIO-NOTES §22).
export async function POST(req: Request, { params }: Params) {
  const { pack, run } = await params;
  return studioHandle(async () => {
    const body = await readJsonBody(req);
    if (body.action === "stop") return { run: await stopCampaign(pack, run) };
    if (body.action === "retry") {
      const retried = await retryCases(pack, run, body.cases, identityOf(req), piExecutor);
      retried.done.catch((error) => console.error("[studio] retry failed:", error));
      return { run: retried.run, unsavedChanges: retried.unsavedChanges, packChanged: retried.packChanged };
    }
    if (body.action === "judge") return { run: await judgeCase(pack, run, body.case, identityOf(req)) };
    if (body.action === "judge-all") {
      const batch = await judgeCampaign(pack, run, identityOf(req));
      batch.done.catch((error) => console.error("[studio] judge failed:", error));
      return { total: batch.total };
    }
    throw new StudioError("invalidRequest", 400);
  });
}

// PUT …/runs/<run> { verdicts: [{ suite, id, verdict: "ok"|"partiel"|"ko"|null, comment? }] }
export async function PUT(req: Request, { params }: Params) {
  const { pack, run } = await params;
  return studioHandle(async () => {
    const body = await readJsonBody(req);
    return { run: await saveVerdicts(pack, run, body.verdicts, identityOf(req)) };
  });
}

// DELETE …/runs/<run>[?sessions=1] — removes the campaign (one version); with sessions=1 its test sessions too.
export async function DELETE(req: Request, { params }: Params) {
  const { pack, run } = await params;
  return studioHandle(async () => deleteRun(pack, run, identityOf(req), { sessions: searchParam(req, "sessions") === "1" }));
}
