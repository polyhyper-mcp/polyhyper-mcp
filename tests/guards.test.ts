import { describe, expect, it } from "vitest";
import { driftExceeded, inventoryBreached, quotePrices } from "../src/rewards/guards.js";

describe("rewards bot safety guards", () => {
  it("trips the midpoint-drift circuit breaker", () => {
    const now = 1_000_000;
    const samples = [{ midpoint: 0.5, ts: now - 5_000 }];
    expect(driftExceeded(samples, 0.5, 150, 15_000, now)).toBe(false);
    expect(driftExceeded(samples, 0.51, 150, 15_000, now)).toBe(true); // 200 bps
    expect(driftExceeded(samples, 0.505, 150, 15_000, now)).toBe(false); // 100 bps
  });

  it("ignores samples outside the drift window", () => {
    const now = 1_000_000;
    const samples = [{ midpoint: 0.4, ts: now - 60_000 }];
    expect(driftExceeded(samples, 0.5, 150, 15_000, now)).toBe(false);
  });

  it("enforces per-market and total inventory caps", () => {
    expect(inventoryBreached({ marketInventory: 50, totalInventory: 80, maxInventory: 200 })).toBe(false);
    expect(inventoryBreached({ marketInventory: 201, totalInventory: 201, maxInventory: 200 })).toBe(true);
    expect(inventoryBreached({ marketInventory: 10, totalInventory: 250, maxInventory: 200 })).toBe(true);
  });

  it("quotes inside the reward max spread with a buffer", () => {
    const quotes = quotePrices({
      midpoint: 0.5,
      maxSpreadCents: 3,
      minSpreadBufferBps: 20,
      tickSize: 0.01,
    });
    expect(quotes.bid).toBeLessThan(0.5);
    expect(quotes.ask).toBeGreaterThan(0.5);
    expect(quotes.quoteSpreadCents).toBeLessThanOrEqual(3);
  });
});
