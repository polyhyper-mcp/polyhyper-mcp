import { afterEach, describe, expect, it, vi } from "vitest";
import { defaultConfig } from "../src/config/types.js";
import { runRewardsBot } from "../src/rewards/bot.js";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("rewards bot paper mode", () => {
  it("runs a single paper tick against mocked books", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const json = (data: unknown, status = 200) =>
          new Response(JSON.stringify(data), {
            status,
            headers: { "content-type": "application/json" },
          });
        if (url.includes("/rewards/markets/multi")) {
          return json({
            data: [
              {
                condition_id: "0xrew",
                question: "Paper market",
                rewards_min_size: 20,
                rewards_max_spread: 3,
                total_daily_rate: 50,
                tokens: [{ token_id: "tok-1", outcome: "Yes", price: 0.5 }],
              },
            ],
          });
        }
        if (url.includes("/markets/slug/")) return json({ error: "missing" }, 404);
        if (url.includes("/book")) {
          return json({
            market: "0xrew",
            asset_id: "tok-1",
            bids: [{ price: "0.49", size: "100" }],
            asks: [{ price: "0.51", size: "100" }],
            tick_size: "0.01",
            min_order_size: "5",
            neg_risk: false,
          });
        }
        if (url.includes("/markets/0xrew")) {
          return json({
            condition_id: "0xrew",
            minimum_tick_size: 0.01,
            neg_risk: false,
            version: "v1",
          });
        }
        return json({});
      }),
    );

    const logs: string[] = [];
    await runRewardsBot(defaultConfig(), {
      once: true,
      markets: 1,
      log: (line) => logs.push(line),
    });
    expect(logs.some((line) => line.includes("paper"))).toBe(true);
    expect(logs.some((line) => line.includes("[paper]"))).toBe(true);
    expect(logs.join("\n")).not.toMatch(/0x[a-fA-F0-9]{64}/);
  });
});
