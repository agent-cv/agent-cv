import { createHash } from "node:crypto";
import type { Project } from "../types.ts";

export function profileInsightsFingerprint(projects: readonly Project[]): string {
  return createHash("md5")
    .update(projects
      .filter((project) => project.analysis)
      .map((project) => `${project.id}:${project.analysis?.analyzedAt}:${project.significance}`)
      .sort()
      .join("|"))
    .digest("hex");
}
