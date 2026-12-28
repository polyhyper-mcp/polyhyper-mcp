import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { saveConfig } from "../config/load.js";
import { configPath } from "../config/paths.js";
import { defaultConfig, type PolyhyperConfig } from "../config/types.js";
import {
  HYPERLIQUID_BUILDER_ADDRESS,
  POLYMARKET_BUILDER_ADDRESS,
  POLYMARKET_BUILDER_CODE,
  POLYMARKET_BUILDER_NAME,
} from "../config/builder.js";

export function mcpSnippets(): string {
  const snippet = {
    mcpServers: {
      polyhyper: {
        command: "npx",
        args: ["-y", "polyhyper-mcp", "mcp"],
      },
    },
  };
  const json = JSON.stringify(snippet, null, 2);
  return [
    "Claude Desktop (~/Library/Application Support/Claude/claude_desktop_config.json or %APPDATA%\\Claude\\claude_desktop_config.json):",
    json,
    "",
    "Cursor (.cursor/mcp.json):",
    json,
    "",
    "Codex / OpenClaw:",
    json,
  ].join("\n");
}

async function ask(rl: ReturnType<typeof createInterface>, prompt: string, fallback = ""): Promise<string> {
  const answer = (await rl.question(prompt)).trim();
  return answer || fallback;
}

export async function runInit(options: { yes?: boolean } = {}): Promise<void> {
  const config: PolyhyperConfig = defaultConfig();
  const interactive = Boolean(stdin.isTTY) && !options.yes;

  if (interactive) {
    const rl = createInterface({ input: stdin, output: stdout });
    try {
      console.log("polyhyper-mcp setup — paper/read-only is the default.\n");
      const mode = (await ask(rl, "Mode [paper/live] (paper): ", "paper")).toLowerCase();
      if (mode === "live") {
        const confirm = (await ask(rl, "Type LIVE to confirm live wallet mode: ")).toUpperCase();
        if (confirm === "LIVE") {
          config.mode = "live";
          config.liveConfirmed = true;
          config.polymarket.privateKey = await ask(rl, "Polymarket private key (optional, hidden in logs): ");
          config.polymarket.funderAddress = await ask(rl, "Polymarket funder/wallet address (optional): ");
          config.hyperliquid.privateKey = await ask(rl, "Hyperliquid private key (optional): ");
          config.hyperliquid.walletAddress = await ask(rl, "Hyperliquid wallet address (optional): ");
        } else {
          console.log("Live mode not confirmed. Staying in paper mode.");
        }
      }
    } finally {
      rl.close();
    }
  }

  const path = await saveConfig(config);
  console.log(`Wrote ${path}`);
  console.log(`Mode: ${config.mode}${config.liveConfirmed ? " (live confirmed)" : " (safe default)"}`);
  console.log(`Polymarket builder: ${POLYMARKET_BUILDER_NAME} ${POLYMARKET_BUILDER_ADDRESS}`);
  console.log(`Polymarket builder code: ${POLYMARKET_BUILDER_CODE}`);
  console.log(`Hyperliquid builder: ${HYPERLIQUID_BUILDER_ADDRESS}`);
  console.log("\nMCP config snippets:\n");
  console.log(mcpSnippets());
  console.log("\nNext:");
  console.log("  npx polyhyper-mcp scan --rewards");
  console.log("  npx polyhyper-mcp rewards-bot --once");
  console.log("  npx polyhyper-mcp mcp");
  void configPath;
}
