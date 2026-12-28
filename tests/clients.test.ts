import { afterEach, describe, expect, it, vi } from "vitest";
import {
  bookDepth,
  currentFifteenMinSlot,
  getClobBook,
  getFifteenMinMarkets,
  getPerpsTickers,
  midpointFromBook,
  searchGammaMarkets,
} from "../src/clients/polymarket.js";
import {
  hip3AssetId,
  listHyperliquidMarkets,
} from "../src/clients/hyperliquid.js";
import { scanRewards } from "../src/rewards/scan.js";
import { compareCrossVenueFunding, normalizeTicker } from "../src/rewards/funding.js";
import { mockFetch } from "./helpers.js";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("mocked exchange clients", () => {
  it("searches Gamma markets and maps volume/spread fields", async () => {
    mockFetch((url) => {
      if (url.includes("/public-search")) {
        return {
          events: [
            {
              markets: [
                {
                  question: "Will BTC go up?",
                  slug: "btc-up",
                  conditionId: "0xabc",
                  clobTokenIds: '["111","222"]',
                  volume: "1000",
                  volume24hr: "200",
                  liquidity: "50",
                  bestBid: 0.4,
                  bestAsk: 0.42,
                  spread: 0.02,
                  endDate: "2026-12-31",
                  version: "v1",
                },
              ],
            },
          ],
        };
      }
      return [];
    });
    const markets = await searchGammaMarkets({ query: "btc", limit: 5 });
    expect(markets[0]?.question).toBe("Will BTC go up?");
    expect(markets[0]?.spread).toBe(0.02);
  });

  it("reads a CLOB book and computes midpoint/depth", async () => {
    mockFetch((url) => {
      if (url.includes("/book")) {
        return {
          market: "0xcond",
          asset_id: "111",
          bids: [
            { price: "0.44", size: "10" },
            { price: "0.45", size: "20" },
          ],
          asks: [
            { price: "0.48", size: "12" },
            { price: "0.47", size: "8" },
          ],
          tick_size: "0.01",
          min_order_size: "5",
          neg_risk: false,
        };
      }
      return {};
    });
    const book = await getClobBook("111");
    expect(midpointFromBook(book)).toBeCloseTo(0.46, 8);
    const depth = bookDepth(book, 2);
    expect(depth.bids[0]?.price).toBe(0.45);
    expect(depth.asks[0]?.price).toBe(0.47);
  });

  it("loads 15-minute markets from deterministic slugs", async () => {
    const slot = currentFifteenMinSlot(1_798_452_900_000);
    mockFetch((url) => {
      if (url.includes(`btc-updown-15m-${slot}`)) {
        return {
          question: "Bitcoin Up or Down",
          slug: `btc-updown-15m-${slot}`,
          conditionId: "0x15m",
          closed: false,
          version: "v2",
          positionIds: ["p1", "p2"],
          clobTokenIds: ["p1", "p2"],
        };
      }
      throw Object.assign(new Error("missing"), { status: 404 });
    });
    // Other coins 404 via thrown fetch — wrap fetch to return 404 instead.
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes(`btc-updown-15m-${slot}`)) {
          return new Response(
            JSON.stringify({
              question: "Bitcoin Up or Down",
              slug: `btc-updown-15m-${slot}`,
              conditionId: "0x15m",
              closed: false,
              version: "v2",
              positionIds: ["p1", "p2"],
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response("missing", { status: 404 });
      }),
    );
    const markets = await getFifteenMinMarkets(1_798_452_900_000);
    expect(markets).toHaveLength(1);
    expect(markets[0]?.slug).toContain("btc-updown-15m");
  });

  it("lists Hyperliquid native and HIP-3 markets", async () => {
    mockFetch((_url, init) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as { type: string; dex?: string };
      if (body.type === "metaAndAssetCtxs" && !body.dex) {
        return [
          { universe: [{ name: "BTC", szDecimals: 5, maxLeverage: 40 }] },
          [{ markPx: "65000", midPx: "65001", oraclePx: "64990", funding: "0.0001", openInterest: "10", dayNtlVlm: "1000" }],
        ];
      }
      if (body.type === "perpDexs") {
        return [null, { name: "xyz", fullName: "XYZ" }];
      }
      if (body.type === "metaAndAssetCtxs" && body.dex === "xyz") {
        return [
          { universe: [{ name: "xyz:NVDA", szDecimals: 2, maxLeverage: 10 }] },
          [{ markPx: "150", midPx: "150.1", oraclePx: "150", funding: "0.00002", openInterest: "3", dayNtlVlm: "90" }],
        ];
      }
      return {};
    });
    const markets = await listHyperliquidMarkets({ includeHip3: true });
    expect(markets.find((m) => m.coin === "BTC")?.funding8h).toBeCloseTo(0.0008, 10);
    const nvda = markets.find((m) => m.coin === "xyz:NVDA");
    expect(nvda?.hip3).toBe(true);
    expect(nvda?.assetId).toBe(hip3AssetId(1, 0));
  });

  it("scans rewards and compares cross-venue funding from mocked APIs", async () => {
    mockFetch((url, init) => {
      if (url.includes("/rewards/markets/multi")) {
        return {
          data: [
            {
              condition_id: "0xrew",
              question: "Rewarded market",
              market_slug: "rewarded",
              rewards_min_size: 50,
              rewards_max_spread: 3,
              total_daily_rate: 200,
              spread: 0.01,
              market_competitiveness: 10,
              tokens: [{ token_id: "tok", outcome: "Yes", price: 0.5 }],
            },
          ],
        };
      }
      if (url.includes("/markets/slug/")) {
        return new Response("missing", { status: 404 });
      }
      if (url.includes("/v1/info/tickers")) {
        return [
          {
            instrument_id: 1,
            symbol: "NVDA-USDC",
            index_price: "150",
            mark_price: "150",
            last_price: "150",
            mid_price: "150",
            open_interest: "10",
            funding_rate: "0.0001",
            next_funding: 1,
            timestamp: 1,
          },
        ];
      }
      if (url.includes("/v1/info/instruments")) return [];
      if (url.includes("hyperliquid")) {
        const body = JSON.parse(String(init?.body ?? "{}")) as { type: string; dex?: string };
        if (body.type === "metaAndAssetCtxs" && !body.dex) {
          return [{ universe: [] }, []];
        }
        if (body.type === "perpDexs") return [null, { name: "xyz" }];
        if (body.dex === "xyz") {
          return [
            { universe: [{ name: "xyz:NVDA", szDecimals: 2, maxLeverage: 10 }] },
            [{ markPx: "151", midPx: "151", funding: "0.00001", openInterest: "2" }],
          ];
        }
      }
      return {};
    });

    const rewards = await scanRewards({ limit: 5, includeFifteenMin: true });
    expect(rewards[0]?.dailyPoolUsd).toBe(200);
    expect(rewards[0]?.qMin).toBeGreaterThan(0);

    const compare = await compareCrossVenueFunding({ limit: 5 });
    expect(normalizeTicker("NVDA-USDC")).toBe("NVDA");
    expect(compare[0]?.ticker).toBe("NVDA");
    expect(compare[0]?.hyperliquidCoin).toBe("xyz:NVDA");
  });

  it("reads Polymarket perps tickers", async () => {
    mockFetch(() => [
      {
        instrument_id: 3,
        symbol: "WTIOIL-USD",
        index_price: "70",
        mark_price: "70",
        last_price: "70",
        mid_price: "70",
        open_interest: "1",
        funding_rate: "0.00001",
        next_funding: 1,
        timestamp: 1,
      },
    ]);
    const tickers = await getPerpsTickers();
    expect(tickers[0]?.symbol).toBe("WTIOIL-USD");
  });
});
