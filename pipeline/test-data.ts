import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

// Fresh checkouts have the generator but no local demo files.
export function demoDirectory(temp: string) {
  if (existsSync("mountain612/applications.json") && existsSync("mountain612/job.json")) {
    return resolve("mountain612");
  }
  execFileSync("python3", [resolve("mountain612.py")], { cwd: temp, stdio: "inherit" });
  return resolve(temp, "mountain612");
}
