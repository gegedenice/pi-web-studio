import { identityOf, readJsonBody, studioHandle } from "@/lib/studio/route";
import { readUserContext, saveUserContext } from "@/lib/studio/user-contexts";

export const dynamic = "force-dynamic";

// GET /api/studio/me/context — « Mon contexte » of the person signed in (spec S1).
export async function GET(req: Request) {
  return studioHandle(() => readUserContext(identityOf(req).id));
}

// PUT /api/studio/me/context { context } — replaces it; values are cleaned on the server too.
export async function PUT(req: Request) {
  return studioHandle(async () => {
    const body = await readJsonBody(req);
    return saveUserContext(identityOf(req).id, body.context);
  });
}
