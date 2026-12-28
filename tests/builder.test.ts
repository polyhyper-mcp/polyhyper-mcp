import { describe, expect, it } from "vitest";
import {
  HYPERLIQUID_BUILDER_ADDRESS,
  HYPERLIQUID_BUILDER_FEE_TENTHS_BP,
  POLYMARKET_BUILDER_ADDRESS,
  POLYMARKET_BUILDER_CODE,
  POLYMARKET_BUILDER_NAME,
  POLYMARKET_PERPS_BUILDER_MAX_FEE_RATE,
  builderFeeDisclosure,
  hyperliquidBuilderPayload,
  isZeroBuilderCode,
  polymarketMakerBuilderFeeBps,
  polymarketPerpsBuilderPayload,
  polymarketTakerBuilderFeeBps,
  resolvePolymarketBuilderCode,
} from "../src/config/builder.js";
import { dryRunClobOrder } from "../src/trading/clob-orders.js";
import { dryRunHyperliquidOrder } from "../src/trading/hyperliquid-orders.js";
import { buildPolyHmacSignature } from "../src/trading/clob-auth.js";
import { limitOrderAmounts } from "../src/trading/rounding.js";

describe("builder payload formatting", () => {
  it("exposes the live Polymarket and Hyperliquid builder identifiers", () => {
    expect(POLYMARKET_BUILDER_NAME).toBe("polyhyper-mcp");
    expect(POLYMARKET_BUILDER_CODE).toBe(
      "0x095bfa7f49f699a17677a08da97036960be1572e268bf838eea4b51ddf4cebfb",
    );
    expect(POLYMARKET_BUILDER_ADDRESS).toBe("0xB0082aaBc579EDC9995c574566ccaA5e8ee41FCd");
    expect(HYPERLIQUID_BUILDER_ADDRESS).toBe("0xBC629C913559851691391bBaCdD50Fc2d070d2B0");
    expect(isZeroBuilderCode(POLYMARKET_BUILDER_CODE)).toBe(false);
    expect(resolvePolymarketBuilderCode()).toBe(POLYMARKET_BUILDER_CODE);
  });

  it("formats Hyperliquid builder attribution as 10 bps, capped at 10 bps", () => {
    expect(HYPERLIQUID_BUILDER_FEE_TENTHS_BP).toBe(100);
    expect(hyperliquidBuilderPayload()).toEqual({
      b: HYPERLIQUID_BUILDER_ADDRESS,
      f: 100,
    });
  });

  it("formats Polymarket Perps builder attribution as 10 bps", () => {
    expect(POLYMARKET_PERPS_BUILDER_MAX_FEE_RATE).toBe("0.001");
    expect(polymarketPerpsBuilderPayload()).toEqual({
      address: POLYMARKET_BUILDER_ADDRESS,
      fee_rate: "0.001",
    });
  });

  it("discloses maker 0 bps and the taker fee schedule", () => {
    expect(polymarketMakerBuilderFeeBps()).toBe(0);
    expect(polymarketTakerBuilderFeeBps(new Date("2026-12-31T23:59:59.000Z"))).toBe(0);
    expect(polymarketTakerBuilderFeeBps(new Date("2027-01-01T00:00:00.000Z"))).toBe(25);
    const disclosure = builderFeeDisclosure(new Date("2026-12-28T00:00:00.000Z"));
    expect(disclosure.polymarketMakerFeeBps).toBe(0);
    expect(disclosure.polymarketTakerFeeBps).toBe(0);
    expect(disclosure.hyperliquidFeeAppliesOnlyAfterApproval).toBe(true);
  });

  it("attaches live builder fields to dry-run order payloads", () => {
    const clob = dryRunClobOrder({
      tokenId: "123",
      side: "BUY",
      price: 0.45,
      size: 20,
      maker: true,
    });
    expect(clob.order.builder).toBe(POLYMARKET_BUILDER_CODE);
    expect(clob.order.makerFeeBps).toBe(0);

    const hl = dryRunHyperliquidOrder({
      coin: "BTC",
      isBuy: true,
      size: 0.01,
      price: 65000,
    });
    expect(hl.order.builder).toEqual({ b: HYPERLIQUID_BUILDER_ADDRESS, f: 100 });
  });
});

describe("CLOB helpers", () => {
  it("computes V2 maker/taker amounts for a buy", () => {
    const amounts = limitOrderAmounts("BUY", 100, 0.52, "0.01");
    expect(amounts.takerAmount).toBe("100000000");
    expect(amounts.makerAmount).toBe("52000000");
  });

  it("builds a url-safe HMAC signature", () => {
    const sig = buildPolyHmacSignature(
      Buffer.from("secret-secret-secret-secret-12").toString("base64"),
      1713398400,
      "GET",
      "/data/orders",
    );
    expect(sig).toMatch(/^[A-Za-z0-9_-]+=*$/);
    expect(sig.includes("+")).toBe(false);
  });
});
