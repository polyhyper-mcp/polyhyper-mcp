import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadConfig, publicConfigView, resolveDryRun, saveConfig } from "../src/config/load.js";
import { defaultConfig } from "../src/config/types.js";
import { redactSecrets, redactText } from "../src/util/redact.js";

const ORIGINAL_HOME = process.env.POLYHYPER_HOME;
const ORIGINAL_CONFIG = process.env.POLYHYPER_CONFIG;

afterEach(() => {
  if (ORIGINAL_HOME === undefined) delete process.env.POLYHYPER_HOME;
  else process.env.POLYHYPER_HOME = ORIGINAL_HOME;
  if (ORIGINAL_CONFIG === undefined) delete process.env.POLYHYPER_CONFIG;
  else process.env.POLYHYPER_CONFIG = ORIGINAL_CONFIG;
});

describe("secret redaction", () => {
  it("never returns private keys in structured logs", () => {
    const redacted = redactSecrets({
      privateKey: "0x" + "ab".repeat(32),
      nested: { apiSecret: "super-secret", wallet: "0x1234" },
    }) as Record<string, unknown>;
    expect(redacted.privateKey).toBe("[redacted]");
    expect((redacted.nested as Record<string, unknown>).apiSecret).toBe("[redacted]");
    expect(redactText("key 0x" + "cd".repeat(32))).toContain("0x[redacted-key]");
    const publicView = redactSecrets({
      conditionId: "0x" + "ab".repeat(32),
      builder: "0x" + "00".repeat(32),
    }) as Record<string, unknown>;
    expect(publicView.conditionId).toBe("0x" + "ab".repeat(32));
    expect(publicView.builder).toBe("0x" + "00".repeat(32));
  });
});

describe("config defaults", () => {
  it("defaults to paper mode and dry-run", async () => {
    const dir = await mkdtemp(join(tmpdir(), "polyhyper-"));
    process.env.POLYHYPER_HOME = dir;
    process.env.POLYHYPER_CONFIG = join(dir, "config.json");
    const config = defaultConfig();
    expect(config.mode).toBe("paper");
    expect(resolveDryRun({ config, dryRun: true })).toBe(true);
    expect(resolveDryRun({ config })).toBe(true);
    await saveConfig(config);
    const loaded = await loadConfig();
    expect(loaded.mode).toBe("paper");
    const raw = await readFile(process.env.POLYHYPER_CONFIG, "utf8");
    expect(raw).toContain("paper");
    expect(publicConfigView(loaded).mode).toBe("paper");
  });
});
