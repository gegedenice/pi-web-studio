import assert from "node:assert/strict";
import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { alice, loadStudio, setupStudioEnv } from "./studio-test-env.mjs";

const [packs, extensions] = await loadStudio("packs", "extensions");

test("the pack's extensions as pi loads them: files, folders with an index, notes from the code; read-only", async (t) => {
  const { packsDir } = setupStudioEnv(t);
  await packs.createPack({ id: "lr", title: "Revue" }, alice);
  assert.deepEqual(extensions.listExtensions("lr"), []);
  const dir = join(packsDir, "lr/.pi/extensions");
  mkdirSync(join(dir, "lecteur-json/lib"), { recursive: true });
  mkdirSync(join(dir, "brouillon"), { recursive: true });
  mkdirSync(join(dir, "lecteur-json/node_modules/x"), { recursive: true });
  writeFileSync(join(dir, "lecteur-json/index.ts"), [
    "import { readFileSync } from \"node:fs\";",
    "export default function (pi) {",
    "  pi.registerTool({ name: \"lire_protocole\", description: \"Lit le protocole\", parameters: {}, async execute() { return readFileSync(\"protocole.json\", \"utf8\"); } });",
    "  pi.registerCommand(\"protocole\", { handler: async (args, ctx) => { await ctx.ui.confirm(\"Lire ?\", \"\"); } });",
    "}",
  ].join("\n"));
  writeFileSync(join(dir, "lecteur-json/lib/util.ts"), "export const apiKey = \"sk-abcdefghijklmnopqrstuvwx\";\n");
  writeFileSync(join(dir, "lecteur-json/package.json"), JSON.stringify({ dependencies: { ajv: "^8" } }));
  writeFileSync(join(dir, "lecteur-json/node_modules/x/index.js"), "x");
  writeFileSync(join(dir, "simple.ts"), "export default function (pi) {}\n");
  writeFileSync(join(dir, "brouillon/notes.md"), "pas d'index");
  writeFileSync(join(dir, "README.md"), "doc");
  symlinkSync("/etc", join(dir, "lien"));

  const list = extensions.listExtensions("lr");
  assert.deepEqual(list.map((item) => [item.name, item.kind, item.loaded, item.entry ?? null]), [
    ["brouillon", "folder", false, null],
    ["lecteur-json", "folder", true, "lecteur-json/index.ts"],
    ["README.md", "file", false, null],
    ["simple.ts", "file", true, "simple.ts"],
  ]);
  const reader = list[1];
  assert.deepEqual(reader.files.map((file) => file.path), ["lecteur-json/index.ts", "lecteur-json/lib/util.ts", "lecteur-json/package.json"], "node_modules left out");
  assert.deepEqual([reader.tools, reader.commands], [["lire_protocole"], ["protocole"]]);
  assert.deepEqual(reader.notes.sort(), ["inlineSecret", "npmDependencies", "uiDialogs"]);
  assert.deepEqual(list[0].notes, ["notLoaded"]);
  assert.deepEqual(list[3].notes, []);
  assert.equal((await packs.packDetails("lr", { valid: 0, total: 0 })).extensionCount, 4);

  assert.match(extensions.readExtensionFile("lr", "lecteur-json/index.ts").content, /lire_protocole/);
  assert.throws(() => extensions.readExtensionFile("lr", "../settings.json"), { code: "invalidPath" });
  assert.throws(() => extensions.readExtensionFile("lr", "lecteur-json/node_modules/x/index.js"), { code: "invalidPath" });
  assert.throws(() => extensions.readExtensionFile("lr", "lien/passwd"), { code: "symlinkRefused" });
  assert.throws(() => extensions.readExtensionFile("lr", "absent.ts"), { code: "fileNotFound" });
});
