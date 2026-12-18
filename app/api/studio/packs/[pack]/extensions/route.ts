import { listExtensions, readExtensionFile } from "@/lib/studio/extensions";
import { searchParam, studioHandle } from "@/lib/studio/route";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ pack: string }> };

// GET …/extensions — the pack's Pi extensions as pi loads them (read-only);
// GET …/extensions?path=<file under .pi/extensions> — one file's text.
export async function GET(req: Request, { params }: Params) {
  const { pack } = await params;
  return studioHandle(() => {
    const path = searchParam(req, "path");
    return path !== null ? { file: readExtensionFile(pack, path) } : { extensions: listExtensions(pack) };
  });
}
