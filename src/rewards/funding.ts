import { getPerpsInstruments, getPerpsTickers } from "../clients/polymarket.js";
import { listHyperliquidMarkets, type HlMarketRow } from "../clients/hyperliquid.js";
import { toNumber } from "../util/math.js";

export interface FundingCompareRow {
  ticker: string;
  polymarketSymbol?: string;
  hyperliquidCoin?: string;
  polymarketFunding?: number;
  hyperliquidFundingHourly?: number;
  hyperliquidFunding8h?: number;
  polymarketMid?: number;
  hyperliquidMid?: number;
  spreadBps?: number;
  fundingDiffHourly?: number;
}

export function normalizeTicker(symbol: string): string {
  return symbol
    .toUpperCase()
    .replace(/^XYZ:/, "")
    .replace(/-USDC$/, "")
    .replace(/-USD$/, "")
    .replace(/-PERP$/, "")
    .replace(/USDT$/, "")
    .replace(/[^A-Z0-9]/g, "");
}

function hlIntervalHours(): number {
  return 1;
}

export async function compareCrossVenueFunding(options: {
  hip3Only?: boolean;
  limit?: number;
} = {}): Promise<FundingCompareRow[]> {
  const [tickers, instruments, hlMarkets] = await Promise.all([
    getPerpsTickers(),
    getPerpsInstruments().catch(() => []),
    listHyperliquidMarkets({ includeHip3: true }),
  ]);

  const intervalById = new Map(
    instruments.map((item) => [item.instrument_id, item.funding_interval ?? "1h"]),
  );

  const hlByTicker = new Map<string, HlMarketRow>();
  for (const market of hlMarkets) {
    if (options.hip3Only && !market.hip3) continue;
    hlByTicker.set(normalizeTicker(market.coin), market);
  }

  const rows: FundingCompareRow[] = [];
  for (const ticker of tickers) {
    const key = normalizeTicker(ticker.symbol);
    const hl = hlByTicker.get(key);
    if (!hl) continue;
    const pmMid = toNumber(ticker.mid_price);
    const hlMid = hl.mid;
    const spreadBps =
      pmMid > 0 && hlMid > 0 ? (Math.abs(pmMid - hlMid) / ((pmMid + hlMid) / 2)) * 10_000 : undefined;
    const pmFunding = toNumber(ticker.funding_rate);
    rows.push({
      ticker: key,
      polymarketSymbol: ticker.symbol,
      hyperliquidCoin: hl.coin,
      polymarketFunding: pmFunding,
      hyperliquidFundingHourly: hl.fundingHourly,
      hyperliquidFunding8h: hl.funding8h,
      polymarketMid: pmMid,
      hyperliquidMid: hlMid,
      spreadBps,
      fundingDiffHourly: pmFunding - hl.fundingHourly,
    });
    void intervalById;
    void hlIntervalHours;
  }

  return rows
    .sort((a, b) => Math.abs(b.fundingDiffHourly ?? 0) - Math.abs(a.fundingDiffHourly ?? 0))
    .slice(0, options.limit ?? 25);
}

export async function hyperliquidFundingTable(options: {
  hip3?: boolean;
  limit?: number;
} = {}): Promise<HlMarketRow[]> {
  const markets = await listHyperliquidMarkets({ includeHip3: options.hip3 !== false });
  const filtered = options.hip3 ? markets.filter((m) => m.hip3) : markets;
  return filtered
    .sort((a, b) => Math.abs(b.funding8h) - Math.abs(a.funding8h))
    .slice(0, options.limit ?? 20);
}
