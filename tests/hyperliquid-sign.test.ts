import { describe, expect, it } from "vitest";
import { privateKeyToAccount } from "viem/accounts";
import { floatToWire, hyperliquidActionHash, signL1Action } from "../src/trading/hyperliquid-sign.js";
import { hyperliquidBuilderPayload } from "../src/config/builder.js";

describe("Hyperliquid signing helpers", () => {
  it("encodes wires without trailing zeros", () => {
    expect(floatToWire(65000)).toBe("65000");
    expect(floatToWire(0.01)).toBe("0.01");
  });

  it("hashes an order action that includes the builder field", () => {
    const action = {
      type: "order",
      orders: [
        {
          a: 0,
          b: true,
          p: "65000",
          s: "0.01",
          r: false,
          t: { limit: { tif: "Gtc" } },
        },
      ],
      grouping: "na",
      builder: hyperliquidBuilderPayload(),
    };
    const hash = hyperliquidActionHash(action, 1_700_000_000_000);
    expect(hash).toMatch(/^0x[0-9a-f]{64}$/);
  });

  it("signs an L1 action with a deterministic test key", async () => {
    const account = privateKeyToAccount(
      "0x0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
    );
    const action = { type: "cancel", cancels: [{ a: 0, o: 1 }] };
    const sig = await signL1Action(account, action, 1_700_000_000_000, true);
    expect(sig.r).toMatch(/^0x[0-9a-f]{64}$/);
    expect(sig.s).toMatch(/^0x[0-9a-f]{64}$/);
    expect([27, 28]).toContain(sig.v);
  });
});
