import { spawn } from "node:child_process";
import { access } from "node:fs/promises";
import { constants } from "node:fs";
import { delimiter, join } from "node:path";

export async function hasAgentCommand(command: string): Promise<boolean> {
  const paths = process.env.PATH?.split(delimiter) ?? [];
  const checks = await Promise.allSettled(
    paths.map((directory) => access(join(directory, command), constants.X_OK)),
  );
  return checks.some((check) => check.status === "fulfilled");
}

export function runAgentCommand(
  label: string,
  command: string,
  args: string[],
  { cwd, input }: { cwd?: string; input?: string } = {},
): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: cwd || undefined,
      stdio: [input === undefined ? "ignore" : "pipe", "pipe", "pipe"],
      timeout: 120_000,
    });

    let stdout = "";
    let stderr = "";
    child.stdout?.setEncoding("utf8").on("data", (chunk: string) => {
      stdout += chunk;
    });
    child.stderr?.setEncoding("utf8").on("data", (chunk: string) => {
      stderr += chunk.slice(0, Math.max(0, 500 - stderr.length));
    });
    child.once("error", reject);
    child.once("close", (code, signal) => {
      if (code === 0) {
        resolve(stdout);
      } else {
        const reason = signal ? `signal ${signal}` : `code ${code}`;
        reject(new Error(`${label} exited with ${reason}: ${stderr}`));
      }
    });
    // The child can exit before it reads stdin. Its exit status carries the error.
    child.stdin?.on("error", () => {});
    child.stdin?.end(input);
  });
}
