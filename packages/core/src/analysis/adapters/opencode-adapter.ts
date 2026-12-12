import { hasAgentCommand, runAgentCommand } from "./agent-command.ts";
import type { AgentAdapter, ProjectAnalysis, ProjectContext } from "../../types.ts";
import { parseStructuredAnalysisResponse } from "../api-parse.ts";

/**
 * OpenCode CLI adapter.
 * Delegates project analysis to the `opencode` agent CLI.
 * https://github.com/opencode-ai/opencode
 */
export class OpenCodeAdapter implements AgentAdapter {
  name = "opencode";

  async isAvailable(): Promise<boolean> {
    return hasAgentCommand("opencode");
  }

  async analyze(context: ProjectContext): Promise<ProjectAnalysis> {
    const prompt = buildPrompt(context);

    const stdout = await runAgentCommand("OpenCode", "opencode", ["run", "-p", prompt], { cwd: context.path });

    if (!stdout.trim()) throw new Error("OpenCode returned empty response");

    if (context.rawPrompt) {
      return { summary: stdout.trim(), techStack: [], contributions: [], analyzedAt: new Date().toISOString(), analyzedBy: "opencode" };
    }

    return parseStructuredAnalysisResponse(stdout, "opencode", { projectName: context.displayName });
  }
}

function buildPrompt(context: ProjectContext): string {
  if (context.rawPrompt) return context.rawPrompt;

  const parts: string[] = [];

  const isOwner = context.isOwner !== false && (context.authorCommitCount ?? 0) > 0;
  if (!isOwner && context.commitCount) {
    parts.push(`NOTE: The user is NOT the author (${context.authorCommitCount ?? 0}/${context.commitCount} commits). Describe what the project does, not what the user built.`, "");
  }

  if (context.previousAnalysis) {
    parts.push(
      "Previous analysis:", JSON.stringify(context.previousAnalysis, null, 2), "",
      "Project changed since. Update the analysis. Respond with ONLY JSON:",
    );
  } else {
    parts.push("Analyze this software project as an experienced CTO evaluating engineering talent. Respond with ONLY a JSON object (no markdown, no explanation).", "");
  }

  parts.push('{"summary": "2-3 sentence description", "techStack": ["Tech1"], "contributions": ["Feature 1"], "impactScore": 7}', "");
  parts.push("impactScore: Rate 1-10 as a senior CTO would. Consider: technical complexity (architecture, scale, novel solutions), real-world value (solves a real problem, has users), engineering quality (tests, CI/CD, clean architecture), scope (full product vs toy/demo).", "");
  if (context.readme) parts.push("=== README ===", context.readme, "");
  if (context.dependencies) parts.push("=== DEPENDENCIES ===", context.dependencies, "");
  if (context.directoryTree) parts.push("=== DIRECTORY STRUCTURE ===", context.directoryTree, "");
  if (context.gitShortlog) parts.push("=== GIT CONTRIBUTORS ===", context.gitShortlog, "");
  if (context.recentCommits) parts.push("=== RECENT COMMITS ===", context.recentCommits, "");

  return parts.join("\n");
}
