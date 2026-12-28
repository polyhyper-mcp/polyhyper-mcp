import { resolvePolymarketBuilderCode } from "../config/builder.js";
import { assertLiveAllowed, hasPolymarketLiveCreds } from "../config/load.js";
import type { PolyhyperConfig } from "../config/types.js";
import {
  getClobBook,
  getClobMarket,
  midpointFromBook,
} from "../clients/polymarket.js";
import {
  cancelAllClobOrders,
  cancelClobOrder,
  dryRunClobOrder,
  placeClobOrder,
} from "../trading/clob-orders.js";
import { toNumber } from "../util/math.js";
import { scanRewards, type RewardScanRow } from "./scan.js";
import {
  driftExceeded,
  inventoryBreached,
  quotePrices,
  type DriftSample,
} from "./guards.js";

export interface RewardsBotOptions {
  live?: boolean;
  maxInventory?: number;
  maxDriftBps?: number;
  markets?: number;
  once?: boolean;
  log?: (line: string) => void;
}

interface RestingQuote {
  tokenId: string;
  conditionId: string;
  bid: number;
  ask: number;
  size: number;
  midpoint: number;
  bidOrderId?: string;
  askOrderId?: string;
}

interface PaperState {
  quotes: RestingQuote[];
  inventory: Record<string, number>;
  drift: Record<string, DriftSample[]>;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function totalInventory(state: PaperState): number {
  return Object.values(state.inventory).reduce((sum, value) => sum + Math.abs(value), 0);
}

async function pickMarkets(count: number): Promise<RewardScanRow[]> {
  const rows = await scanRewards({ limit: Math.max(count * 4, 12), includeFifteenMin: true });
  const funded = rows.filter((row) => row.tokenId && row.dailyPoolUsd > 0);
  const fallback = rows.filter((row) => row.tokenId);
  return (funded.length ? funded : fallback).slice(0, count);
}

export async function runRewardsBot(
  config: PolyhyperConfig,
  options: RewardsBotOptions = {},
): Promise<void> {
  const log = options.log ?? ((line: string) => console.error(line));
  const live = Boolean(options.live);
  if (live) {
    assertLiveAllowed(config, "polymarket", true);
    if (!hasPolymarketLiveCreds(config)) {
      throw new Error("Live rewards-bot requires Polymarket credentials.");
    }
  }

  const maxInventory = options.maxInventory ?? config.rewardsBot.maxInventory;
  const maxDriftBps = options.maxDriftBps ?? config.rewardsBot.maxDriftBps;
  const marketCount = options.markets ?? config.rewardsBot.markets;
  const builderCode = resolvePolymarketBuilderCode(config.builderCode);

  const state: PaperState = { quotes: [], inventory: {}, drift: {} };
  let stopping = false;

  const shutdown = async (reason: string) => {
    if (stopping) return;
    stopping = true;
    log(`rewards-bot shutting down (${reason})`);
    if (live) {
      try {
        await cancelAllClobOrders(config);
        log("cancelled all open CLOB orders");
      } catch (error) {
        log(`cancel-all failed: ${error instanceof Error ? error.message : String(error)}`);
      }
    } else {
      state.quotes = [];
      log("paper quotes cleared");
    }
  };

  process.once("SIGINT", () => {
    void shutdown("SIGINT").then(() => process.exit(0));
  });
  process.once("SIGTERM", () => {
    void shutdown("SIGTERM").then(() => process.exit(0));
  });

  log(
    `rewards-bot starting mode=${live ? "LIVE" : "paper"} markets=${marketCount} maxInventory=${maxInventory} maxDriftBps=${maxDriftBps} makerBuilderFeeBps=0`,
  );

  const tick = async () => {
    const selected = await pickMarkets(marketCount);
    if (!selected.length) {
      log("no reward markets available");
      return;
    }

    for (const market of selected) {
      const tokenId = market.tokenId!;
      const book = await getClobBook(tokenId);
      const mid = midpointFromBook(book) ?? market.midpoint;
      const tickSize = toNumber(book.tick_size, 0.01);
      const samples = state.drift[tokenId] ?? [];
      samples.push({ midpoint: mid, ts: Date.now() });
      state.drift[tokenId] = samples.slice(-20);

      if (driftExceeded(samples, mid, maxDriftBps, config.rewardsBot.driftWindowMs)) {
        log(`drift breaker ${market.question}: midpoint moved more than ${maxDriftBps} bps`);
        const existing = state.quotes.find((q) => q.tokenId === tokenId);
        if (live && existing?.bidOrderId) await cancelClobOrder(config, existing.bidOrderId);
        if (live && existing?.askOrderId) await cancelClobOrder(config, existing.askOrderId);
        state.quotes = state.quotes.filter((q) => q.tokenId !== tokenId);
        continue;
      }

      const marketInv = state.inventory[tokenId] ?? 0;
      if (
        inventoryBreached({
          marketInventory: marketInv,
          totalInventory: totalInventory(state),
          maxInventory,
        })
      ) {
        log(`inventory cap hit for ${market.question}: ${marketInv}`);
        continue;
      }

      const quotes = quotePrices({
        midpoint: mid,
        maxSpreadCents: market.maxSpreadCents || 3,
        minSpreadBufferBps: config.rewardsBot.minSpreadBufferBps,
        tickSize,
      });
      const size = Math.max(market.minSize || toNumber(book.min_order_size, 5), 5);
      const clobMarket = await getClobMarket(book.market);

      if (!live) {
        const paperBid = dryRunClobOrder({
          tokenId,
          side: "BUY",
          price: quotes.bid,
          size,
          postOnly: true,
          maker: true,
          builderCode,
        });
        const paperAsk = dryRunClobOrder({
          tokenId,
          side: "SELL",
          price: quotes.ask,
          size,
          postOnly: true,
          maker: true,
          builderCode,
        });
        state.quotes = state.quotes.filter((q) => q.tokenId !== tokenId);
        state.quotes.push({
          tokenId,
          conditionId: market.conditionId,
          bid: quotes.bid,
          ask: quotes.ask,
          size,
          midpoint: mid,
        });
        log(
          `[paper] ${market.question} mid=${mid.toFixed(4)} bid=${quotes.bid} ask=${quotes.ask} size=${size} pool=$${market.dailyPoolUsd} version=${clobMarket.version ?? "?"}`,
        );
        void paperBid;
        void paperAsk;
        continue;
      }

      const bidResp = (await placeClobOrder(config, {
        tokenId,
        side: "BUY",
        price: quotes.bid,
        size,
        postOnly: true,
        maker: true,
        builderCode,
      })) as { orderID?: string; id?: string };
      const askResp = (await placeClobOrder(config, {
        tokenId,
        side: "SELL",
        price: quotes.ask,
        size,
        postOnly: true,
        maker: true,
        builderCode,
      })) as { orderID?: string; id?: string };

      state.quotes = state.quotes.filter((q) => q.tokenId !== tokenId);
      state.quotes.push({
        tokenId,
        conditionId: market.conditionId,
        bid: quotes.bid,
        ask: quotes.ask,
        size,
        midpoint: mid,
        bidOrderId: bidResp.orderID ?? bidResp.id,
        askOrderId: askResp.orderID ?? askResp.id,
      });
      log(
        `[live] quoted ${market.question} bid=${quotes.bid} ask=${quotes.ask} size=${size} builder=${builderCode.slice(0, 10)}…`,
      );
    }
  };

  await tick();
  if (options.once) {
    await shutdown("once");
    return;
  }

  while (!stopping) {
    await sleep(config.rewardsBot.pollIntervalMs);
    if (stopping) break;
    try {
      await tick();
    } catch (error) {
      log(`tick error: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}
