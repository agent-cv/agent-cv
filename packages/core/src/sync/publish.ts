import { getAgentCvApiUrl, readAuthToken } from "../auth/index.ts";
import { profileInsightsFingerprint } from "../insights/fingerprint.ts";
import { INVENTORY_VERSION, type Inventory, type Project } from "../types.ts";

function publicProject(project: Project) {
  const {
    id, displayName, type, language, frameworks, dateRange, hasGit, commitCount,
    authorCommitCount, lastCommit, analysis, tags, isPublic, isOwner, stars,
    significance, tier, projectGroup,
  } = project;

  return {
    id, displayName, type, language, frameworks, dateRange, hasGit, commitCount,
    authorCommitCount, lastCommit, tags, isPublic, isOwner, stars, significance, tier, projectGroup,
    hasUncommittedChanges: false,
    analysis: analysis && {
      summary: analysis.summary,
      techStack: analysis.techStack,
      contributions: analysis.contributions,
      analyzedAt: analysis.analyzedAt,
      analyzedBy: analysis.analyzedBy,
    },
    included: true,
    remoteUrl: isPublic ? project.remoteUrl : undefined,
  };
}

export function buildPublication(inventory: Inventory) {
  const projects = inventory.projects.filter((project) =>
    project.included !== false && !project.tags.includes("removed"),
  );
  const { profile, insights } = inventory;
  const summary = insights._fingerprint === profileInsightsFingerprint(projects) ? insights : {};
  const socials = profile.socials;
  return {
    inventory: { version: INVENTORY_VERSION, projects: projects.map(publicProject) },
    name: profile.name,
    bio: summary.bio,
    narrative: summary.narrative,
    strongestSkills: summary.strongestSkills,
    uniqueTraits: summary.uniqueTraits,
    highlights: summary.highlights,
    highlightsByYear: summary.highlightsByYear,
    yearlyThemes: summary.yearlyThemes,
    yearlyInsights: summary.yearlyInsights,
    socialLinks: {
      github: socials?.github ? `https://github.com/${socials.github}` : undefined,
      twitter: socials?.twitter ? `https://twitter.com/${socials.twitter}` : undefined,
      linkedin: socials?.linkedin ? `https://linkedin.com/in/${socials.linkedin}` : undefined,
      telegram: socials?.telegram ? `https://t.me/${socials.telegram}` : undefined,
      website: socials?.website,
      email: profile.emailPublic ? profile.emails[0] : undefined,
    },
  };
}

async function requestPublication(base: string, method: "PUT" | "DELETE", body?: string) {
  const token = await readAuthToken();
  if (!token?.jwt) throw new Error("Run `agent-cv login` first.");
  const response = await fetch(`${base}/api/publication`, {
    method,
    headers: { Authorization: `Bearer ${token.jwt}`, ...(body && { "Content-Type": "application/json" }) },
    body,
    signal: AbortSignal.timeout(30_000),
    redirect: "error",
  });
  if (response.status === 401) throw new Error("AUTH_EXPIRED");
  if (!response.ok) {
    const result = await response.json().catch(() => undefined) as { error?: string } | undefined;
    throw new Error(result?.error ?? `Publication request failed (HTTP ${response.status})`);
  }
  return response;
}

export async function publishViaSync(
  inventory: Inventory,
  opts: { apiBaseUrl?: string } = {},
): Promise<{ url: string; username: string }> {
  const base = (opts.apiBaseUrl ?? getAgentCvApiUrl()).replace(/\/+$/, "");
  const publication = buildPublication(inventory);
  if (!publication.inventory.projects.length) throw new Error("Choose at least one project before publishing.");
  const response = await requestPublication(base, "PUT", JSON.stringify(publication));
  const result = await response.json() as { username?: string };
  if (!result.username || !/^[a-z0-9-]+$/i.test(result.username)) {
    throw new Error("Server did not confirm the published profile.");
  }
  return { url: `${base}/${result.username}`, username: result.username };
}

export async function unpublishViaSync(): Promise<void> {
  const response = await requestPublication(getAgentCvApiUrl(), "DELETE");
  if (response.status !== 204) throw new Error("Server did not confirm removal of the profile.");
}
