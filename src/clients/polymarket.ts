import { httpJson, qs } from "../util/http.js";
import { parseJsonArray, toNumber } from "../util/math.js";
import {
  FIFTEEN_MIN_COINS,
  POLYMARKET_CLOB,
  POLYMARKET_DATA,
  POLYMARKET_GAMMA,
  POLYMARKET_PERPS,
} from "./endpoints.js";

export interface GammaMarket {
  id?: string;
  question?: string;
  slug?: string;
  conditionId?: string;
  clobTokenIds?: string | string[];
  positionIds?: string[];
  outcomes?: string | string[];
  outcomePrices?: string | string[];
  volume?: string | number;
  volume24hr?: string | number;
  liquidity?: string | number;
  spread?: string | number;
  bestBid?: string | number;
  bestAsk?: string | number;
  endDate?: string;
  active?: boolean;
  closed?: boolean;
  version?: string;
  negRisk?: boolean;
  rewardsMinSize?: number;
  rewardsMaxSpread?: number;
  orderMinSize?: number;
  orderPriceMinTickSize?: number;
}

export interface ClobBookLevel {
  price: string;
  size: string;
}

export interface ClobBook {
  market: string;
  asset_id: string;
  timestamp?: string;
  hash?: string;
  bids: ClobBookLevel[];
  asks: ClobBookLevel[];
  min_order_size?: string;
  tick_size?: string;
  neg_risk?: boolean;
  last_trade_price?: string;
}

export interface ClobMarket {
  condition_id: string;
  question?: string;
  market_slug?: string;
  minimum_order_size?: number;
  minimum_tick_size?: number;
  neg_risk?: boolean;
  version?: string;
  tokens?: Array<{ token_id: string; outcome: string; price?: number }>;
  rewards?: unknown;
}

export interface RewardMarket {
  condition_id: string;
  question?: string;
  market_slug?: string;
  market_id?: string;
  rewards_min_size?: number;
  rewards_max_spread?: number;
  rewards_config?: Array<{
    asset_address?: string;
    start_date?: string;
    end_date?: string;
    rate_per_day?: number;
    total_rewards?: number;
  }>;
  native_daily_rate?: number;
  total_daily_rate?: number;
  spread?: number;
  volume_24hr?: number;
  market_competitiveness?: number;
  tokens?: Array<{ token_id: string; outcome: string; price?: number }>;
  end_date?: string;
}

export interface PerpsTicker {
  instrument_id: number;
  symbol: string;
  index_price: string;
  mark_price: string;
  last_price: string;
  mid_price: string;
  open_interest: string;
  funding_rate: string;
  next_funding: number;
  timestamp: number;
}

export interface PerpsInstrument {
  instrument_id: number;
  symbol: string;
  quote_asset?: string;
  funding_interval?: string;
  category?: string;
}

export function tokenIdsForMarket(market: GammaMarket): string[] {
  if (market.version === "v2" && market.positionIds?.length) {
    return market.positionIds.map(String);
  }
  return parseJsonArray(market.clobTokenIds);
}

export async function searchGammaMarkets(options: {
  query?: string;
  limit?: number;
}): Promise<GammaMarket[]> {
  const limit = options.limit ?? 20;
  if (options.query) {
    const search = await httpJson<{ events?: Array<{ markets?: GammaMarket[]; title?: string }> }>(
      `${POLYMARKET_GAMMA}/public-search${qs({ q: options.query, limit_per_type: limit })}`,
    );
    const fromEvents = (search.events ?? []).flatMap((event) => event.markets ?? []);
    if (fromEvents.length) return fromEvents.slice(0, limit);
  }
  return httpJson<GammaMarket[]>(
    `${POLYMARKET_GAMMA}/markets${qs({
      active: true,
      closed: false,
      limit,
      order: "volume24hr",
      ascending: false,
    })}`,
  );
}

export async function getGammaMarketBySlug(slug: string): Promise<GammaMarket | null> {
  try {
    return await httpJson<GammaMarket>(`${POLYMARKET_GAMMA}/markets/slug/${encodeURIComponent(slug)}`);
  } catch {
    return null;
  }
}

export async function getClobBook(tokenId: string): Promise<ClobBook> {
  return httpJson<ClobBook>(`${POLYMARKET_CLOB}/book${qs({ token_id: tokenId })}`);
}

export async function getClobMidpoint(tokenId: string): Promise<number> {
  const data = await httpJson<{ mid: string }>(
    `${POLYMARKET_CLOB}/midpoint${qs({ token_id: tokenId })}`,
  );
  return toNumber(data.mid);
}

export async function getClobSpread(tokenId: string): Promise<number> {
  const data = await httpJson<{ spread: string }>(
    `${POLYMARKET_CLOB}/spread${qs({ token_id: tokenId })}`,
  );
  return toNumber(data.spread);
}

export async function getClobMarket(conditionId: string): Promise<ClobMarket> {
  return httpJson<ClobMarket>(`${POLYMARKET_CLOB}/markets/${conditionId}`);
}

export async function getCurrentRewards(limitPages = 2): Promise<RewardMarket[]> {
  const out: RewardMarket[] = [];
  let cursor = "";
  for (let i = 0; i < limitPages; i++) {
    const page = await httpJson<{
      data: RewardMarket[];
      next_cursor?: string;
    }>(`${POLYMARKET_CLOB}/rewards/markets/current${qs({ next_cursor: cursor || undefined })}`);
    out.push(...(page.data ?? []));
    if (!page.next_cursor || page.next_cursor === "LTE=") break;
    cursor = page.next_cursor;
  }
  return out;
}

export async function getRewardMarketsMulti(options: {
  query?: string;
  pageSize?: number;
} = {}): Promise<RewardMarket[]> {
  const page = await httpJson<{ data: RewardMarket[] }>(
    `${POLYMARKET_CLOB}/rewards/markets/multi${qs({
      q: options.query,
      order_by: "rate_per_day",
      position: "DESC",
      page_size: options.pageSize ?? 50,
    })}`,
  );
  return page.data ?? [];
}

export async function getRewardsForMarket(conditionId: string): Promise<RewardMarket | null> {
  try {
    const page = await httpJson<{ data: RewardMarket[] }>(
      `${POLYMARKET_CLOB}/rewards/markets/${conditionId}`,
    );
    return page.data?.[0] ?? null;
  } catch {
    return null;
  }
}

export function currentFifteenMinSlot(nowMs = Date.now()): number {
  return Math.floor(nowMs / 1000 / 900) * 900;
}

export async function getFifteenMinMarkets(nowMs = Date.now()): Promise<GammaMarket[]> {
  const slot = currentFifteenMinSlot(nowMs);
  const markets: GammaMarket[] = [];
  for (const coin of FIFTEEN_MIN_COINS) {
    const market = await getGammaMarketBySlug(`${coin}-updown-15m-${slot}`);
    if (market && market.closed !== true) markets.push(market);
  }
  return markets;
}

export async function getPolymarketPositions(user: string, limit = 50): Promise<unknown> {
  return httpJson(
    `${POLYMARKET_DATA}/v2/positions${qs({ user, status: "OPEN", limit })}`,
  );
}

export async function getPerpsTickers(): Promise<PerpsTicker[]> {
  return httpJson<PerpsTicker[]>(`${POLYMARKET_PERPS}/v1/info/tickers`);
}

export async function getPerpsInstruments(): Promise<PerpsInstrument[]> {
  return httpJson<PerpsInstrument[]>(`${POLYMARKET_PERPS}/v1/info/instruments`);
}

export async function getPerpsFunding(instrumentId: number): Promise<unknown> {
  return httpJson(
    `${POLYMARKET_PERPS}/v1/info/funding${qs({ instrument_id: instrumentId })}`,
  );
}

export async function getPerpsBuilderStatus(address: string): Promise<unknown> {
  return httpJson(`${POLYMARKET_PERPS}/v1/info/builder${qs({ address })}`);
}

export function bookDepth(book: ClobBook, levels = 5): {
  bids: Array<{ price: number; size: number }>;
  asks: Array<{ price: number; size: number }>;
} {
  const bids = [...(book.bids ?? [])]
    .map((l) => ({ price: toNumber(l.price), size: toNumber(l.size) }))
    .sort((a, b) => b.price - a.price)
    .slice(0, levels);
  const asks = [...(book.asks ?? [])]
    .map((l) => ({ price: toNumber(l.price), size: toNumber(l.size) }))
    .sort((a, b) => a.price - b.price)
    .slice(0, levels);
  return { bids, asks };
}

export function midpointFromBook(book: ClobBook): number | null {
  const { bids, asks } = bookDepth(book, 1);
  const bid = bids[0]?.price;
  const ask = asks[0]?.price;
  if (bid == null || ask == null) return null;
  return (bid + ask) / 2;
}
