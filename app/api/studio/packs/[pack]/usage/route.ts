import { identityOf, readJsonBody, searchParam, studioHandle } from "@/lib/studio/route";
import { conversationEvaluations, deleteUsageEvaluation, listUsageEvaluations, saveUsageEvaluation } from "@/lib/studio/usage/evaluations";
import { readUsageGrid } from "@/lib/studio/usage/grid";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ pack: string }> };

// GET …/usage[?session=<id>] — the usage-test evaluations (of one conversation), with the grid (STUDIO-NOTES §27).
export async function GET(req: Request, { params }: Params) {
  const { pack } = await params;
  return studioHandle(() => {
    const session = searchParam(req, "session");
    const evaluations = session ? conversationEvaluations(pack, session) : listUsageEvaluations(pack);
    return { evaluations, grid: readUsageGrid(pack), me: identityOf(req).id };
  });
}

// PUT …/usage { sessionId, ratings, anomalies, positives, issues, improvements } — the signed-in tester's evaluation.
export async function PUT(req: Request, { params }: Params) {
  const { pack } = await params;
  return studioHandle(async () => ({ evaluation: await saveUsageEvaluation(pack, await readJsonBody(req), identityOf(req)) }));
}

// DELETE …/usage?session=<id> — removes the signed-in tester's own evaluation of that conversation.
export async function DELETE(req: Request, { params }: Params) {
  const { pack } = await params;
  return studioHandle(async () => {
    await deleteUsageEvaluation(pack, searchParam(req, "session"), identityOf(req));
    return { deleted: true };
  });
}
