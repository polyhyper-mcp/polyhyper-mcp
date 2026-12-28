import { loadConfig, resolveDryRun } from "../config/load.js";
import { approveHyperliquidBuilder, hyperliquidBuilderStatus } from "../trading/hyperliquid-orders.js";
import {
  approvePolymarketPerpsBuilder,
  dryRunApproveBuilder,
  polymarketPerpsBuilderInfo,
} from "../trading/perps-builder.js";
import { jsonText } from "../util/table.js";
import { redactSecrets } from "../util/redact.js";

export async function runApproveBuilder(options: {
  venue?: string;
  live?: boolean;
}): Promise<void> {
  const config = await loadConfig();
  const venue = options.venue ?? "all";
  const dryRun = resolveDryRun({ config, liveFlag: options.live, dryRun: options.live ? false : true });

  if (venue === "hyperliquid" || venue === "all") {
    if (dryRun || !config.hyperliquid.privateKey) {
      console.log(jsonText(dryRunApproveBuilder("hyperliquid")));
    } else {
      const result = await approveHyperliquidBuilder(config);
      console.log(jsonText(redactSecrets(result)));
      try {
        console.log(jsonText(await hyperliquidBuilderStatus(config)));
      } catch {
        // Status query is optional after approval.
      }
    }
  }

  if (venue === "polymarket-perps" || venue === "all") {
    console.log(jsonText(await polymarketPerpsBuilderInfo()));
    if (dryRun || !config.polymarket.privateKey) {
      console.log(jsonText(dryRunApproveBuilder("polymarket-perps")));
    } else {
      const result = await approvePolymarketPerpsBuilder(config);
      console.log(jsonText(redactSecrets(result)));
    }
  }
}
