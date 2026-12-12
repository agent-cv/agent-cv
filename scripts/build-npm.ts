#!/usr/bin/env bun
import { copyFile } from "node:fs/promises";
import { join } from "node:path";

const packageDir = "dist/npm";
const bundleDir = join(packageDir, "dist");

console.log("Building for npm...");
const result = await Bun.build({
  entrypoints: ["src/cli.ts"],
  outdir: bundleDir,
  target: "node",
  minify: true,
});

if (!result.success) {
  console.error("Build failed:", result.logs);
  process.exit(1);
}

const code = await Bun.file(join(bundleDir, "cli.js")).text();
const output = `#!/usr/bin/env node\n${code.replace(/^#![^\n]*\n/, "")}`;
await Bun.write(join(bundleDir, "cli.js"), output);

const { name, version, description, bin, engines, keywords, license, repository, homepage } =
  await Bun.file("package.json").json();

await Bun.write(join(packageDir, "package.json"), JSON.stringify({
  name,
  version,
  description,
  type: "module",
  bin,
  engines,
  keywords,
  license,
  repository,
  homepage,
  files: ["dist"],
}, null, 2) + "\n");
await copyFile("README.md", join(packageDir, "README.md"));
await copyFile("LICENSE", join(packageDir, "LICENSE"));

console.log(`Built npm package in ${packageDir}`);
