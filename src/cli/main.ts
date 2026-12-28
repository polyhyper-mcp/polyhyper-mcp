import { loadConfig, publicConfigView } from "../config/load.js";
import { startHttpServer } from "../mcp/http.js";
import { startStdioServer } from "../mcp/stdio.js";
import { runRewardsBot } from "../rewards/bot.js";
import { jsonText } from "../util/table.js";
import { flagBool, flagNumber, flagString, parseArgs } from "./args.js";
import { runApproveBuilder } from "./approve.js";
import { HELP_TEXT } from "./help.js";
import { runInit } from "./init.js";
import { runScan } from "./scan.js";

export async function main(argv = process.argv.slice(2)): Promise<void> {
  const parsed = parseArgs(argv);
  if (parsed.command === "help" || flagBool(parsed.flags, "help") || parsed.command === "--help") {
    console.log(HELP_TEXT);
    return;
  }

  switch (parsed.command) {
    case "init":
      await runInit({ yes: flagBool(parsed.flags, "yes") });
      return;
    case "mcp": {
      if (flagBool(parsed.flags, "http")) {
        await startHttpServer(
          flagNumber(parsed.flags, "port") ?? 3333,
          flagString(parsed.flags, "host") ?? "127.0.0.1",
        );
        return;
      }
      await startStdioServer();
      return;
    }
    case "scan":
      await runScan({
        rewards: flagBool(parsed.flags, "rewards"),
        funding: flagBool(parsed.flags, "funding"),
        hip3: flagBool(parsed.flags, "hip3"),
      });
      return;
    case "rewards-bot": {
      const config = await loadConfig();
      await runRewardsBot(config, {
        live: flagBool(parsed.flags, "live"),
        maxInventory: flagNumber(parsed.flags, "max-inventory"),
        maxDriftBps: flagNumber(parsed.flags, "max-drift-bps"),
        markets: flagNumber(parsed.flags, "markets"),
        once: flagBool(parsed.flags, "once"),
      });
      return;
    }
    case "approve-builder":
      await runApproveBuilder({
        venue: flagString(parsed.flags, "venue"),
        live: flagBool(parsed.flags, "live"),
      });
      return;
    case "status": {
      const config = await loadConfig();
      console.log(jsonText(publicConfigView(config)));
      return;
    }
    default:
      console.error(`Unknown command: ${parsed.command}\n`);
      console.log(HELP_TEXT);
      process.exitCode = 1;
  }
}
