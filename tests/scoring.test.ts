import { describe, expect, it } from "vitest";
import {
  eligibleForRewards,
  estimateYieldScore,
  minScore,
  orderScore,
  twoSidedQuoteScore,
} from "../src/rewards/scoring.js";

describe("Rewards 2.0 scoring", () => {
  it("matches the documented quadratic order score", () => {
    // v=3 cents, s=1 cent → ((3-1)/3)^2 = 4/9
    expect(orderScore({ maxSpreadCents: 3, spreadCents: 1, size: 100 })).toBeCloseTo(4 / 9, 10);
    expect(orderScore({ maxSpreadCents: 3, spreadCents: 2, size: 100 })).toBeCloseTo(1 / 9, 10);
    expect(orderScore({ maxSpreadCents: 3, spreadCents: 3, size: 100 })).toBeCloseTo(0, 10);
    expect(orderScore({ maxSpreadCents: 3, spreadCents: 3.1, size: 100 })).toBe(0);
  });

  it("applies the in-game multiplier", () => {
    expect(orderScore({ maxSpreadCents: 3, spreadCents: 1, size: 1, inGameMultiplier: 2 })).toBeCloseTo(
      (4 / 9) * 2,
      10,
    );
  });

  it("boosts two-sided quotes and still scores single-sided inside [0.10, 0.90]", () => {
    expect(minScore(90, 30, 0.5)).toBe(30);
    expect(minScore(90, 0, 0.5)).toBe(30); // 90 / c, c=3
    expect(minScore(90, 0, 0.05)).toBe(0);
    expect(minScore(90, 12, 0.95)).toBe(12);
  });

  it("computes a two-sided quote Q_min and yield score", () => {
    const scored = twoSidedQuoteScore({
      midpoint: 0.5,
      maxSpreadCents: 3,
      quoteSpreadCents: 1,
      size: 100,
    });
    expect(scored.qMin).toBeCloseTo((4 / 9) * 100, 8);
    expect(estimateYieldScore({ dailyPoolUsd: 100, qMin: 50, competitiveness: 50 })).toBeCloseTo(50, 5);
  });

  it("checks min size and max spread eligibility", () => {
    expect(
      eligibleForRewards({ size: 100, minSize: 50, spreadCents: 1.2, maxSpreadCents: 3 }),
    ).toBe(true);
    expect(
      eligibleForRewards({ size: 10, minSize: 50, spreadCents: 1.2, maxSpreadCents: 3 }),
    ).toBe(false);
  });
});
