import { getPerpsTickers } from "../clients/polymarket.js";
import { scanRewards } from "../rewards/scan.js";
import { compareCrossVenueFunding, hyperliquidFundingTable } from "../rewards/funding.js";
import { formatPct, formatUsd, toNumber } from "../util/math.js";
import { renderTable } from "../util/table.js";

export async function runScan(flags: {
  rewards?: boolean;
  funding?: boolean;
  hip3?: boolean;
}): Promise<void> {
  const rewards = flags.rewards || (!flags.funding && !flags.hip3);
  if (rewards) {
    const rows = await scanRewards({ limit: 12, includeFifteenMin: true });
    console.log("Polymarket Liquidity Rewards 2.0 + 15-min markets\n");
    console.log(
      renderTable(
        ["Pool$/d", "MaxSpr¢", "MinSz", "Mid", "Yield", "Src", "Market"],
        rows.map((row) => [
          formatUsd(row.dailyPoolUsd, 0),
          row.maxSpreadCents.toFixed(1),
          row.minSize.toFixed(0),
          row.midpoint.toFixed(3),
          formatUsd(row.yieldScore, 2),
          row.source,
          row.question.slice(0, 56),
        ]),
      ),
    );
    console.log("");
  }

  if (flags.funding || flags.hip3) {
    const hl = await hyperliquidFundingTable({ hip3: Boolean(flags.hip3), limit: 12 });
    console.log(flags.hip3 ? "Hyperliquid HIP-3 funding\n" : "Hyperliquid funding\n");
    console.log(
      renderTable(
        ["Coin", "Mid", "OI", "Fund 1h", "Fund 8h", "Ann."],
        hl.map((row) => [
          row.coin,
          row.mid.toFixed(4),
          formatUsd(row.openInterest, 2),
          formatPct(row.fundingHourly, 4),
          formatPct(row.funding8h, 4),
          formatPct(row.fundingAnnualized, 2),
        ]),
      ),
    );
    console.log("");

    const pm = await getPerpsTickers();
    console.log("Polymarket Perps funding\n");
    console.log(
      renderTable(
        ["Symbol", "Mid", "OI", "Funding"],
        pm.slice(0, 12).map((row) => [
          row.symbol,
          row.mid_price,
          row.open_interest,
          formatPct(toNumber(row.funding_rate), 4),
        ]),
      ),
    );
    console.log("");

    const compare = await compareCrossVenueFunding({ hip3Only: Boolean(flags.hip3), limit: 12 });
    console.log("Cross-venue funding compare\n");
    console.log(
      renderTable(
        ["Ticker", "PM fund", "HL 1h", "Diff", "Spr bps"],
        compare.map((row) => [
          row.ticker,
          formatPct(row.polymarketFunding ?? 0, 4),
          formatPct(row.hyperliquidFundingHourly ?? 0, 4),
          formatPct(row.fundingDiffHourly ?? 0, 4),
          (row.spreadBps ?? 0).toFixed(1),
        ]),
      ),
    );
  }
}
