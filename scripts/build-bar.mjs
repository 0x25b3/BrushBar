#!/usr/bin/env node
/**
 * Builds the app for installing on a bar from this computer: `busy-cli build`, but archived without macOS file
 * metadata.
 *
 * busy-cli packs `dist/<id>.tgz` with the system `tar`. On macOS that tar stores every file's extended attributes
 * (such as the protected `com.apple.provenance`) in the archive, and the bar unpacks them as `._*` files next to the
 * app's own: twice the files, and installs that sometimes stopped halfway. This script lets busy-cli build the
 * package folder and archives it without them. On other systems it archives the same way, minus the macOS flags.
 * The catalog builds the app on Linux with busy-cli itself, where none of this applies.
 *
 *     npm run build:bar && npm run app:stop && npm run app:install && npm run app:run
 */

import { execFileSync } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const { id } = JSON.parse(readFileSync(join(ROOT, "src", "appmeta", "manifest.json"), "utf8"));
const dist = join(ROOT, "dist");

execFileSync("npx", ["busy-cli", "build", "--emit", "dir"], { cwd: ROOT, stdio: "inherit" });
const flags = process.platform === "darwin" ? ["--no-xattrs", "--no-mac-metadata"] : [];
execFileSync("tar", [...flags, "-czf", join(dist, `${id}.tgz`), "-C", dist, id], {
  stdio: "inherit",
  env: { ...process.env, COPYFILE_DISABLE: "1" },
});
rmSync(join(dist, id), { recursive: true, force: true });
console.log(`dist/${id}.tgz, without file metadata`);
