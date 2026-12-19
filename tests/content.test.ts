import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";

// Teach node the "@/" alias and extensionless imports the app code uses.
const root = new URL("../", import.meta.url);
registerHooks({
  resolve(specifier, context, next) {
    const url = specifier.startsWith("@/")
      ? new URL(`${specifier.slice(2)}.ts`, root)
      : specifier.startsWith("./") && new URL(`${specifier}.ts`, context.parentURL);
    return url && existsSync(url) ? { url: url.href, shortCircuit: true } : next(specifier, context);
  },
});
const { buildResolvedContent } = await import("../lib/content/shape.ts");
const { hero } = await import("../lib/copy.ts");

test("written copy shows when nothing is saved in the admin", () => {
  assert.ok(hero.lede.text);
  assert.equal(buildResolvedContent({}).hero.lede.text, hero.lede.text);
});
test("a saved value wins, and a saved blank still hides the slot", () => {
  assert.equal(buildResolvedContent({ "hero.lede": "mine" }).hero.lede.text, "mine");
  assert.equal(buildResolvedContent({ "hero.lede": "" }).hero.lede.text, null);
});
test("text saved before Perficient was added stays on its own job", () => {
  const { experience } = buildResolvedContent({ "experience.0.description": "saved" });
  assert.equal(experience.find((e) => e.description === "saved")?.company, "Pantheon Lab");
});
