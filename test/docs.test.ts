import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const file = (path: string) => new URL(`../${path}`, import.meta.url);
const read = (path: string) => readFileSync(file(path), "utf8");

test("README.md carries the catalog description, word for word", () => {
  const catalog = read("CATALOG.md");
  const fromHowItWorks = catalog.slice(catalog.indexOf("## How it works"));
  assert.ok(read("README.md").includes(fromHowItWorks.trim()), "copy CATALOG.md's text into README.md");
});

test("the catalog description stays within the catalog's limits", () => {
  const catalog = read("CATALOG.md");
  assert.ok(catalog.length >= 50 && catalog.length <= 4000, `${catalog.length} characters`);
  assert.doesNotMatch(catalog, /!\[/, "no images: the catalog refuses them");
  assert.equal(JSON.parse(read("catalog.json")).description, "@CATALOG.md");
});

test("every image the README shows exists", () => {
  for (const [, path] of read("README.md").matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)) assert.ok(existsSync(file(path!)), path);
});
