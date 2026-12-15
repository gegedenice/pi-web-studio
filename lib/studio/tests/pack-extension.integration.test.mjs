// A pack's own Pi extension (.pi/extensions) in a test session: pi loads it
// from the trusted packs folder, and its tool stays active next to the
// pack's test tools (STUDIO-NOTES §26).
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { alice, loadStudio, setupStudioEnv } from "../studio-test-env.mjs";

const [packs, rpc] = await loadStudio("packs", "../rpc-manager");
const { trustPacksDirectory } = await import("../trust-packs.mjs");

test("a pack's extension loads in a session started like a test case, its tool active beside the test tools", { timeout: 60_000 }, async (t) => {
  const { base, packsDir } = setupStudioEnv(t);
  trustPacksDirectory({ agentDir: join(base, "agent"), packsDir });
  await packs.createPack({ id: "lr", title: "Revue" }, alice);
  mkdirSync(join(packsDir, "lr/.pi/extensions"), { recursive: true });
  writeFileSync(join(packsDir, "lr/.pi/extensions/lecteur.ts"), [
    "export default function (pi) {",
    "  pi.registerTool({",
    "    name: \"lire_protocole\", label: \"Lire le protocole\", description: \"Lit protocole.json\",",
    "    parameters: { type: \"object\", properties: {} },",
    "    async execute() { return { content: [{ type: \"text\", text: \"{}\" }], details: {} }; },",
    "  });",
    "}",
  ].join("\n"));
  const started = await rpc.startRpcSession(`__studio_test__ext`, "", join(packsDir, "lr"), { toolNames: ["read"] });
  t.after(() => started.session.shutdown());
  const tools = await started.session.send({ type: "get_tools" });
  const active = (Array.isArray(tools) ? tools : tools.tools ?? []).filter((tool) => tool.active !== false).map((tool) => tool.name);
  assert.ok(active.includes("lire_protocole"), `extension tool active: ${active.join(", ")}`);
  assert.ok(active.includes("read"));
  assert.ok(!active.includes("bash"), "the pack's test tools still decide the coding tools");
});
