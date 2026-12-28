import { describe, expect, it } from "vitest";
import { parseArgs } from "../src/cli/args.js";
import { HELP_TEXT } from "../src/cli/help.js";
import { mcpSnippets } from "../src/cli/init.js";
import { main } from "../src/cli/main.js";

describe("CLI", () => {
  it("parses rewards-bot flags", () => {
    const parsed = parseArgs([
      "rewards-bot",
      "--live",
      "--max-inventory",
      "200",
      "--max-drift-bps",
      "150",
      "--markets",
      "3",
    ]);
    expect(parsed.command).toBe("rewards-bot");
    expect(parsed.flags.live).toBe(true);
    expect(parsed.flags["max-inventory"]).toBe("200");
    expect(parsed.flags["max-drift-bps"]).toBe("150");
    expect(parsed.flags.markets).toBe("3");
  });

  it("prints help and MCP snippets", async () => {
    expect(HELP_TEXT).toContain("polyhyper-mcp init");
    expect(HELP_TEXT).toContain("rewards-bot");
    const snippets = mcpSnippets();
    expect(snippets).toContain("Claude Desktop");
    expect(snippets).toContain("Cursor");
    expect(snippets).toContain("Codex");
    expect(snippets).toContain("polyhyper-mcp");
    await main(["help"]);
  });
});
