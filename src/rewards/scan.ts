import {
  getFifteenMinMarkets,
  getRewardMarketsMulti,
  getRewardsForMarket,
  tokenIdsForMarket,
  type GammaMarket,
  type RewardMarket,
} from "../clients/polymarket.js";
import { toNumber } from "../util/math.js";
import {
  eligibleForRewards,
  estimateYieldScore,
  twoSidedQuoteScore,
} from "./scoring.js";

export interface RewardScanRow {
  question: string;
  slug?: string;
  conditionId: string;
  tokenId?: string;
  minSize: number;
  maxSpreadCents: number;
  dailyPoolUsd: number;
  midpoint: number;
  spread: number;
  competitiveness: number;
  qMin: number;
  yieldScore: number;
  eligibleExample: boolean;
  source: "rewards" | "15m";
}

function dailyPool(market: RewardMarket): number {
  if (market.total_daily_rate != null) return toNumber(market.total_daily_rate);
  if (market.native_daily_rate != null) return toNumber(market.native_daily_rate);
  return (market.rewards_config ?? []).reduce(
    (sum, cfg) => sum + toNumber(cfg.rate_per_day),
    0,
  );
}

function midpointOf(market: RewardMarket): number {
  const yes = market.tokens?.find((t) => t.outcome.toLowerCase() === "yes") ?? market.tokens?.[0];
  return toNumber(yes?.price, 0.5);
}

export function scoreRewardMarket(market: RewardMarket, source: "rewards" | "15m" = "rewards"): RewardScanRow {
  const minSize = toNumber(market.rewards_min_size, 0);
  const maxSpreadCents = toNumber(market.rewards_max_spread, 0);
  const midpoint = midpointOf(market);
  const pool = dailyPool(market);
  const quoteSpreadCents = Math.max(0.1, maxSpreadCents * 0.4);
  const scored = twoSidedQuoteScore({
    midpoint,
    maxSpreadCents: maxSpreadCents || 1,
    quoteSpreadCents,
    size: Math.max(minSize, 1),
  });
  const competitiveness = toNumber(market.market_competitiveness);
  return {
    question: market.question ?? market.market_slug ?? market.condition_id,
    slug: market.market_slug,
    conditionId: market.condition_id,
    tokenId: market.tokens?.[0]?.token_id,
    minSize,
    maxSpreadCents,
    dailyPoolUsd: pool,
    midpoint,
    spread: toNumber(market.spread),
    competitiveness,
    qMin: scored.qMin,
    yieldScore: estimateYieldScore({
      dailyPoolUsd: pool,
      qMin: scored.qMin,
      competitiveness,
    }),
    eligibleExample: eligibleForRewards({
      size: minSize,
      minSize,
      spreadCents: quoteSpreadCents,
      maxSpreadCents,
    }),
    source,
  };
}

async function fifteenMinRewardRows(): Promise<RewardScanRow[]> {
  const markets = await getFifteenMinMarkets();
  const rows: RewardScanRow[] = [];
  for (const market of markets) {
    const conditionId = market.conditionId;
    if (!conditionId) continue;
    const rewards = await getRewardsForMarket(conditionId);
    const tokenId = tokenIdsForMarket(market)[0];
    const synthetic: RewardMarket = {
      condition_id: conditionId,
      question: market.question,
      market_slug: market.slug,
      rewards_min_size: rewards?.rewards_min_size ?? market.rewardsMinSize ?? 50,
      rewards_max_spread: rewards?.rewards_max_spread ?? market.rewardsMaxSpread ?? 4.5,
      rewards_config: rewards?.rewards_config,
      total_daily_rate: rewards?.total_daily_rate,
      native_daily_rate: rewards?.native_daily_rate,
      spread: toNumber(market.spread),
      tokens: tokenId
        ? [{ token_id: tokenId, outcome: "Yes", price: toNumber(market.bestBid, 0.5) }]
        : rewards?.tokens,
    };
    rows.push(scoreRewardMarket(synthetic, "15m"));
  }
  return rows;
}

export async function scanRewards(options: {
  query?: string;
  limit?: number;
  includeFifteenMin?: boolean;
} = {}): Promise<RewardScanRow[]> {
  const limit = options.limit ?? 15;
  const markets = await getRewardMarketsMulti({
    query: options.query,
    pageSize: Math.max(limit, 20),
  });
  const rewardRows = markets
    .filter((market) => dailyPool(market) > 0 || toNumber(market.rewards_max_spread) > 0)
    .map((market) => scoreRewardMarket(market, "rewards"))
    .sort((a, b) => b.dailyPoolUsd - a.dailyPoolUsd || b.yieldScore - a.yieldScore);

  const fifteenMin =
    options.includeFifteenMin === false ? [] : await fifteenMinRewardRows();
  const reserved = fifteenMin.slice(0, Math.min(fifteenMin.length, Math.max(1, Math.floor(limit / 3) || 1)));
  const seen = new Set(reserved.map((row) => row.conditionId));
  const combined = [...reserved];
  for (const row of rewardRows) {
    if (combined.length >= limit) break;
    if (seen.has(row.conditionId)) continue;
    seen.add(row.conditionId);
    combined.push(row);
  }
  return combined;
}

export function fifteenMinTokenHint(market: GammaMarket): string | undefined {
  return tokenIdsForMarket(market)[0];
}
