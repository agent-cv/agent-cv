import { writeFile } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { resolveAdapter } from "@agent-cv/core/src/analysis/adapters/resolve-adapter.ts";
import { assignTiers } from "@agent-cv/core/src/discovery/significance.ts";
import { profileInsightsFingerprint } from "@agent-cv/core/src/insights/fingerprint.ts";
import { generateProfileInsights } from "@agent-cv/core/src/insights/bio-generator.ts";
import { readInventory, writeInventory } from "@agent-cv/core/src/inventory/store.ts";
import { MarkdownRenderer } from "@agent-cv/core/src/output/markdown-renderer.ts";
import { analyzeProjects, recountAndTag, scanAndMerge } from "@agent-cv/core/src/pipeline.ts";
import type { GenerateFlowOptions } from "./generate.machine.ts";

export async function generateHeadless(
  directory: string | undefined,
  options: GenerateFlowOptions & { local?: boolean },
): Promise<void> {
  if (options.interactive || options.github || options.includeForks || options.yes) {
    throw new Error("This mode creates a local draft. Use an interactive terminal for GitHub scanning and run `agent-cv publish` to share.");
  }
  if (!options.local && !options.dryRun && (!options.all || !options.agent || options.agent === "auto")) {
    throw new Error("Without a terminal, pass --local for a metadata draft or --all --agent <name> to explicitly enable AI analysis.");
  }

  const path = directory || (await readInventory()).scanPaths.at(-1);
  if (!path) throw new Error("Specify a directory, for example `agent-cv generate ~/Projects --local`.");

  const root = resolve(path);
  const { inventory, projects } = await scanAndMerge(root, undefined, {
    skipGitHubEnrich: true,
    fresh: options.fresh,
    persist: false,
    reportTelemetry: !options.local && !options.dryRun,
  });
  const selected = projects.filter((project) => {
    if (project.source === "github") return false;
    const subpath = relative(root, project.path);
    return subpath !== ".." && !subpath.startsWith(`..${sep}`) && !isAbsolute(subpath)
      && (options.all || project.included !== false);
  });
  if (!selected.length) throw new Error("No projects selected in this directory.");

  const emails = options.email?.split(",").map((email) => email.trim()).filter(Boolean);
  if (emails?.length) {
    if (options.local || options.dryRun) {
      const { recountAuthorCommitsBatch } = await import("@agent-cv/core/src/discovery/git-metadata.ts");
      const counts = await recountAuthorCommitsBatch(selected, emails);
      for (const project of selected) {
        const count = counts.get(project.path);
        if (count) project.authorCommitCount = count.authorCommits;
      }
    } else {
      await recountAndTag(selected, emails);
    }
  }

  if (!options.local && !options.dryRun) {
    const { adapter } = await resolveAdapter(options.agent);
    const result = await analyzeProjects(selected, adapter, inventory, { noCache: options.noCache });
    if (result.failed.length) {
      await writeInventory(inventory);
      throw new Error(`${result.failed.length} project analyses failed: ${result.failed[0].error}`);
    }
    const tiers = assignTiers(selected);
    for (const project of selected) {
      const tier = tiers.get(project.id);
      if (tier) {
        project.tier = tier.tier;
        project.significance = tier.score;
      }
    }
    const fingerprint = profileInsightsFingerprint(selected);
    if (fingerprint !== inventory.insights._fingerprint) {
      const insights = await generateProfileInsights(selected, adapter);
      if (insights) inventory.insights = { ...insights, _fingerprint: fingerprint };
    }
  }

  if (!options.dryRun) await writeInventory(inventory);
  const markdown = new MarkdownRenderer().render(inventory, selected.map((project) => project.id));
  if (options.output && !options.dryRun) await writeFile(options.output, markdown, "utf8");
  else process.stdout.write(markdown);
}
