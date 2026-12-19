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
  assert.equal(buildResolvedContent({ "hero.lede": "", _v: "2" }).hero.lede.text, null);
});
test("text saved before Perficient was added stays on its own job", () => {
  const { experience } = buildResolvedContent({ "experience.0.description": "saved" });
  assert.equal(experience.find((e) => e.description === "saved")?.company, "Pantheon Lab");
});

const { toSaved } = await import("../lib/content/schema.ts");
const { site } = await import("../lib/site.ts");

test("a pre-redesign admin save does not hide or override the new copy", () => {
  // The old editor saved every field, so blank todo slots and old defaults were stored.
  const { hero, site: s } = buildResolvedContent({
    "hero.lede": "",
    "site.title": "Ethan Harianto — Stanford CS '26",
    "site.location": "San Francisco Bay Area",
  });
  assert.ok(hero.lede.text);
  assert.equal(s.title, site.title);
  assert.equal(s.location, site.location);
});
test("saving stores only real edits, and a blank made today still hides", () => {
  const saved = toSaved({ "hero.lede": "", "site.location": site.location, "site.name": "E", junk: "x", "site.email": 3 });
  assert.deepEqual(saved, { "hero.lede": "", "site.name": "E", _v: "2" });
  assert.equal(buildResolvedContent(saved).hero.lede.text, null);
});
