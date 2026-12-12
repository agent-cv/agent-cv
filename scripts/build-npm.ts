#!/usr/bin/env bun
import { copyFile, mkdir, readdir, stat } from "node:fs/promises";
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

// Locate PGlite dist. It's a transitive dep (via bettersync) so node_modules
// layout depends on bun's hoist heuristics. Try a couple of known paths.
async function findPgliteDist(): Promise<string> {
  const candidates = [
    "node_modules/@electric-sql/pglite/dist",
  ];
  // .bun hoisted layout (most common with bun install)
  try {
    const entries = await readdir("node_modules/.bun");
    for (const e of entries) {
      if (e.startsWith("@electric-sql+pglite@")) {
        candidates.push(`node_modules/.bun/${e}/node_modules/@electric-sql/pglite/dist`);
      }
    }
  } catch {
    /* */
  }
  for (const c of candidates) {
    try {
      await stat(join(c, "postgres.data"));
      return c;
    } catch {
      /* */
    }
  }
  throw new Error("Could not find @electric-sql/pglite/dist — run `bun install` first");
}
const pgliteDist = await findPgliteDist();

await mkdir(bundleDir, { recursive: true });
const assets = ["postgres.data", "postgres.wasm"];
for (const asset of assets) {
  const from = join(pgliteDist, asset);
  const to = join(bundleDir, asset);
  try {
    await copyFile(from, to);
    const size = (await Bun.file(to).size) / 1024 / 1024;
    console.log(`Copied ${asset} (${size.toFixed(1)} MB)`);
  } catch (err) {
    console.error(`Failed to copy ${asset} from ${from}:`, err);
    process.exit(1);
  }
}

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
