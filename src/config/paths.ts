import { homedir } from "node:os";
import { join } from "node:path";

export function configDir(): string {
  return process.env.POLYHYPER_HOME?.trim() || join(homedir(), ".polyhyper");
}

export function configPath(): string {
  return process.env.POLYHYPER_CONFIG?.trim() || join(configDir(), "config.json");
}
