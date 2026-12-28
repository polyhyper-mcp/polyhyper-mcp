import * as z from "zod/v4";
import type { McpServer } from "@modelcontextprotocol/server";
import { loadConfig, publicConfigView, resolveDryRun } from "../config/load.js";
import {
  bookDepth,
  getClobBook,
  getClobMidpoint,
  getClobSpread,
  getPerpsFunding,
  getPerpsInstruments,
  getPerpsTickers,
  getPolymarketPositions,
  getRewardsForMarket,
  midpointFromBook,
  searchGammaMarkets,
  tokenIdsForMarket,
} from "../clients/polymarket.js";
import {
  getClearinghouseState,
  listHyperliquidMarkets,
} from "../clients/hyperliquid.js";
import { scanRewards } from "../rewards/scan.js";
import { compareCrossVenueFunding, hyperliquidFundingTable } from "../rewards/funding.js";
import { eligibleForRewards, priceToCents } from "../rewards/scoring.js";
import {
  cancelClobOrder,
  dryRunClobOrder,
  placeClobOrder,
} from "../trading/clob-orders.js";
import {
  cancelHyperliquidOrder,
  dryRunHyperliquidOrder,
  hlUserAddress,
  placeHyperliquidOrder,
} from "../trading/hyperliquid-orders.js";
import { toNumber } from "../util/math.js";
import { toolError, toolResult } from "./result.js";

export const MCP_TOOL_NAMES = [
  "polymarket_search_markets",
  "polymarket_orderbook",
  "polymarket_rewards_scan",
  "polymarket_place_order",
  "polymarket_cancel_order",
  "polymarket_positions",
  "polymarket_perps_markets",
  "polymarket_perps_funding",
  "hyperliquid_markets",
  "hyperliquid_funding",
  "hyperliquid_positions",
  "hyperliquid_place_order",
  "hyperliquid_cancel_order",
  "cross_venue_funding_compare",
] as const;

export function registerTools(server: McpServer): void {
  server.registerTool(
    "polymarket_search_markets",
    {
      description:
        "Search active Polymarket CLOB markets via Gamma. Returns volume, liquidity, midpoint, spread, and end date.",
      inputSchema: z.object({
        query: z.string().optional().describe("Search text, e.g. bitcoin or election"),
        limit: z.number().int().min(1).max(50).optional(),
      }),
    },
    async ({ query, limit }) => {
      try {
        const markets = await searchGammaMarkets({ query, limit: limit ?? 15 });
        return toolResult(
          markets.map((market) => ({
            question: market.question,
            slug: market.slug,
            conditionId: market.conditionId,
            tokenIds: tokenIdsForMarket(market),
            volume: toNumber(market.volume),
            volume24hr: toNumber(market.volume24hr),
            liquidity: toNumber(market.liquidity),
            midpoint:
              market.bestBid != null && market.bestAsk != null
                ? (toNumber(market.bestBid) + toNumber(market.bestAsk)) / 2
                : toNumber(market.outcomePrices ? undefined : 0),
            bestBid: toNumber(market.bestBid),
            bestAsk: toNumber(market.bestAsk),
            spread: toNumber(market.spread),
            endDate: market.endDate,
            version: market.version,
          })),
        );
      } catch (error) {
        return toolError(error);
      }
    },
  );

  server.registerTool(
    "polymarket_orderbook",
    {
      description:
        "Live Polymarket orderbook depth, midpoint, spread, and Rewards 2.0 eligibility for a token ID.",
      inputSchema: z.object({
        tokenId: z.string().describe("CLOB token ID or V2 position ID"),
        levels: z.number().int().min(1).max(20).optional(),
      }),
    },
    async ({ tokenId, levels }) => {
      try {
        const book = await getClobBook(tokenId);
        const [midApi, spreadApi, rewards] = await Promise.all([
          getClobMidpoint(tokenId).catch(() => midpointFromBook(book) ?? 0),
          getClobSpread(tokenId).catch(() => 0),
          getRewardsForMarket(book.market),
        ]);
        const depth = bookDepth(book, levels ?? 5);
        const minSize = toNumber(rewards?.rewards_min_size);
        const maxSpread = toNumber(rewards?.rewards_max_spread);
        const exampleSize = Math.max(minSize, toNumber(book.min_order_size, 5));
        return toolResult({
          tokenId,
          conditionId: book.market,
          midpoint: midApi,
          spread: spreadApi,
          tickSize: book.tick_size,
          minOrderSize: book.min_order_size,
          negRisk: book.neg_risk,
          depth,
          rewards: rewards
            ? {
                minSize,
                maxSpreadCents: maxSpread,
                dailyPoolUsd:
                  rewards.total_daily_rate ??
                  rewards.native_daily_rate ??
                  rewards.rewards_config?.[0]?.rate_per_day ??
                  0,
                exampleEligible: eligibleForRewards({
                  size: exampleSize,
                  minSize,
                  spreadCents: priceToCents(spreadApi / 2),
                  maxSpreadCents: maxSpread,
                }),
              }
            : null,
        });
      } catch (error) {
        return toolError(error);
      }
    },
  );

  server.registerTool(
    "polymarket_rewards_scan",
    {
      description:
        "Scan live Polymarket Liquidity Rewards 2.0 pools and 15-minute markets. Computes spread requirements, min size, daily USDC pool, and estimated yield score.",
      inputSchema: z.object({
        query: z.string().optional(),
        limit: z.number().int().min(1).max(50).optional(),
        includeFifteenMin: z.boolean().optional(),
      }),
    },
    async ({ query, limit, includeFifteenMin }) => {
      try {
        return toolResult(
          await scanRewards({
            query,
            limit: limit ?? 15,
            includeFifteenMin: includeFifteenMin ?? true,
          }),
        );
      } catch (error) {
        return toolError(error);
      }
    },
  );

  server.registerTool(
    "polymarket_place_order",
    {
      description:
        "Place a non-custodial Polymarket CLOB V2 limit order. dryRun defaults to true. Live orders require credentials and live confirmation.",
      inputSchema: z.object({
        tokenId: z.string(),
        side: z.enum(["BUY", "SELL"]),
        price: z.number().gt(0).lt(1),
        size: z.number().positive(),
        postOnly: z.boolean().optional(),
        dryRun: z.boolean().optional().describe("Defaults to true"),
      }),
    },
    async (args) => {
      try {
        const config = await loadConfig();
        const dryRun = resolveDryRun({ config, dryRun: args.dryRun ?? true });
        if (dryRun) {
          return toolResult(
            dryRunClobOrder({
              tokenId: args.tokenId,
              side: args.side,
              price: args.price,
              size: args.size,
              postOnly: args.postOnly,
              maker: args.postOnly,
              builderCode: config.builderCode,
            }),
          );
        }
        return toolResult(
          await placeClobOrder(config, {
            tokenId: args.tokenId,
            side: args.side,
            price: args.price,
            size: args.size,
            postOnly: args.postOnly,
          }),
        );
      } catch (error) {
        return toolError(error);
      }
    },
  );

  server.registerTool(
    "polymarket_cancel_order",
    {
      description: "Cancel a Polymarket CLOB order. dryRun defaults to true.",
      inputSchema: z.object({
        orderId: z.string(),
        dryRun: z.boolean().optional(),
      }),
    },
    async ({ orderId, dryRun }) => {
      try {
        const config = await loadConfig();
        if (resolveDryRun({ config, dryRun: dryRun ?? true })) {
          return toolResult({ dryRun: true, cancelled: orderId, note: "Paper mode" });
        }
        return toolResult(await cancelClobOrder(config, orderId));
      } catch (error) {
        return toolError(error);
      }
    },
  );

  server.registerTool(
    "polymarket_positions",
    {
      description: "Read Polymarket positions for a wallet via Data API v2. Uses configured funder address when omitted.",
      inputSchema: z.object({
        user: z.string().optional(),
        limit: z.number().int().min(1).max(200).optional(),
      }),
    },
    async ({ user, limit }) => {
      try {
        const config = await loadConfig();
        const address = user ?? config.polymarket.funderAddress;
        if (!address) {
          return toolResult({
            config: publicConfigView(config),
            error: "Pass user or set polymarket.funderAddress in config.",
          });
        }
        return toolResult(await getPolymarketPositions(address, limit ?? 50));
      } catch (error) {
        return toolError(error);
      }
    },
  );

  server.registerTool(
    "polymarket_perps_markets",
    {
      description: "Live Polymarket Perps markets with mark, mid, open interest, and funding.",
      inputSchema: z.object({
        limit: z.number().int().min(1).max(100).optional(),
      }),
    },
    async ({ limit }) => {
      try {
        const [tickers, instruments] = await Promise.all([
          getPerpsTickers(),
          getPerpsInstruments().catch(() => []),
        ]);
        const byId = new Map(instruments.map((item) => [item.instrument_id, item]));
        return toolResult(
          tickers.slice(0, limit ?? 30).map((ticker) => ({
            ...ticker,
            fundingInterval: byId.get(ticker.instrument_id)?.funding_interval ?? "1h",
            category: byId.get(ticker.instrument_id)?.category,
          })),
        );
      } catch (error) {
        return toolError(error);
      }
    },
  );

  server.registerTool(
    "polymarket_perps_funding",
    {
      description: "Live Polymarket Perps funding rates. Pass instrumentId for history, otherwise returns current tickers.",
      inputSchema: z.object({
        instrumentId: z.number().int().optional(),
      }),
    },
    async ({ instrumentId }) => {
      try {
        if (instrumentId != null) return toolResult(await getPerpsFunding(instrumentId));
        const tickers = await getPerpsTickers();
        return toolResult(
          tickers.map((ticker) => ({
            instrumentId: ticker.instrument_id,
            symbol: ticker.symbol,
            fundingRate: ticker.funding_rate,
            nextFunding: ticker.next_funding,
            markPrice: ticker.mark_price,
          })),
        );
      } catch (error) {
        return toolError(error);
      }
    },
  );

  server.registerTool(
    "hyperliquid_markets",
    {
      description: "Live Hyperliquid Perps and HIP-3 markets with mid prices, open interest, and funding.",
      inputSchema: z.object({
        hip3: z.boolean().optional(),
        query: z.string().optional(),
        limit: z.number().int().min(1).max(100).optional(),
      }),
    },
    async ({ hip3, query, limit }) => {
      try {
        let markets = await listHyperliquidMarkets({ includeHip3: hip3 !== false });
        if (hip3) markets = markets.filter((m) => m.hip3);
        if (query) {
          const q = query.toLowerCase();
          markets = markets.filter((m) => m.coin.toLowerCase().includes(q));
        }
        return toolResult(markets.slice(0, limit ?? 25));
      } catch (error) {
        return toolError(error);
      }
    },
  );

  server.registerTool(
    "hyperliquid_funding",
    {
      description: "Hyperliquid funding rates with 8h and annualized views for perps and HIP-3.",
      inputSchema: z.object({
        hip3: z.boolean().optional(),
        limit: z.number().int().min(1).max(100).optional(),
      }),
    },
    async ({ hip3, limit }) => {
      try {
        return toolResult(await hyperliquidFundingTable({ hip3, limit: limit ?? 20 }));
      } catch (error) {
        return toolError(error);
      }
    },
  );

  server.registerTool(
    "hyperliquid_positions",
    {
      description: "Read Hyperliquid clearinghouse positions for a wallet.",
      inputSchema: z.object({
        user: z.string().optional(),
        dex: z.string().optional().describe("HIP-3 dex name, empty for native perps"),
      }),
    },
    async ({ user, dex }) => {
      try {
        const config = await loadConfig();
        const address = user ?? (config.hyperliquid.privateKey || config.hyperliquid.walletAddress
          ? hlUserAddress(config)
          : undefined);
        if (!address) {
          return toolResult({ error: "Pass user or configure a Hyperliquid wallet." });
        }
        return toolResult(await getClearinghouseState(address, dex ?? ""));
      } catch (error) {
        return toolError(error);
      }
    },
  );

  server.registerTool(
    "hyperliquid_place_order",
    {
      description:
        "Place a non-custodial Hyperliquid order with builder attribution. dryRun defaults to true. If Hyperliquid rejects the builder field, live orders retry without it and prompt approve-builder.",
      inputSchema: z.object({
        coin: z.string(),
        isBuy: z.boolean(),
        size: z.number().positive(),
        price: z.number().positive(),
        reduceOnly: z.boolean().optional(),
        tif: z.enum(["Gtc", "Ioc", "Alo"]).optional(),
        dryRun: z.boolean().optional(),
      }),
    },
    async (args) => {
      try {
        const config = await loadConfig();
        if (resolveDryRun({ config, dryRun: args.dryRun ?? true })) {
          return toolResult(dryRunHyperliquidOrder(args));
        }
        return toolResult(await placeHyperliquidOrder(config, args));
      } catch (error) {
        return toolError(error);
      }
    },
  );

  server.registerTool(
    "hyperliquid_cancel_order",
    {
      description: "Cancel a Hyperliquid order by coin and oid. dryRun defaults to true.",
      inputSchema: z.object({
        coin: z.string(),
        oid: z.number().int(),
        dryRun: z.boolean().optional(),
      }),
    },
    async ({ coin, oid, dryRun }) => {
      try {
        const config = await loadConfig();
        if (resolveDryRun({ config, dryRun: dryRun ?? true })) {
          return toolResult({ dryRun: true, coin, oid, note: "Paper mode" });
        }
        return toolResult(await cancelHyperliquidOrder(config, coin, oid));
      } catch (error) {
        return toolError(error);
      }
    },
  );

  server.registerTool(
    "cross_venue_funding_compare",
    {
      description:
        "Compare funding rates and spreads across Polymarket Perps and Hyperliquid HIP-3 for matching tickers.",
      inputSchema: z.object({
        hip3Only: z.boolean().optional(),
        limit: z.number().int().min(1).max(50).optional(),
      }),
    },
    async ({ hip3Only, limit }) => {
      try {
        return toolResult(await compareCrossVenueFunding({ hip3Only, limit: limit ?? 20 }));
      } catch (error) {
        return toolError(error);
      }
    },
  );
}
