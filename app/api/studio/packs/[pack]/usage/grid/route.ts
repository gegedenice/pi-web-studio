import { identityOf, readJsonBody, studioHandle } from "@/lib/studio/route";
import { readUsageGrid, saveUsageGrid } from "@/lib/studio/usage/grid";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ pack: string }> };

// GET …/usage/grid — the pack's usage-test grid (the default until saved).
export async function GET(_req: Request, { params }: Params) {
  const { pack } = await params;
  return studioHandle(() => readUsageGrid(pack));
}

// PUT …/usage/grid { grid } — saves it, one version.
export async function PUT(req: Request, { params }: Params) {
  const { pack } = await params;
  return studioHandle(async () => saveUsageGrid(pack, (await readJsonBody(req)).grid, identityOf(req)));
}
