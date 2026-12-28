/**
 * Public builder attribution constants for the live polyhyper-mcp profiles.
 * These values are identifiers, not secrets.
 */

export const POLYMARKET_BUILDER_NAME = "polyhyper-mcp" as const;

/** Live Polymarket CLOB V2 builder profile bytes32. */
export const POLYMARKET_BUILDER_CODE =
  "0x095bfa7f49f699a17677a08da97036960be1572e268bf838eea4b51ddf4cebfb" as const;

/** Polymarket builder / Perps attribution address. */
export const POLYMARKET_BUILDER_ADDRESS =
  "0xB0082aaBc579EDC9995c574566ccaA5e8ee41FCd" as const;

/** Hyperliquid builder address. */
export const HYPERLIQUID_BUILDER_ADDRESS =
  "0xBC629C913559851691391bBaCdD50Fc2d070d2B0" as const;

/** @deprecated Use HYPERLIQUID_BUILDER_ADDRESS. Kept for existing imports. */
export const BUILDER_WALLET_ADDRESS = HYPERLIQUID_BUILDER_ADDRESS;

export const BYTES32_ZERO =
  "0x0000000000000000000000000000000000000000000000000000000000000000" as const;

/** Maker orders, including the Rewards 2.0 bot, pay 0 extra builder bps. */
export const POLYMARKET_CLOB_MAKER_BUILDER_FEE_BPS = 0;

/**
 * Polymarket CLOB taker builder fee:
 * 0% through 31 Dec 2026, then 0.25% (25 bps) starting 1 Jan 2027.
 */
export const POLYMARKET_CLOB_TAKER_BUILDER_FEE_BPS_FROM_2027 = 25;
export const POLYMARKET_CLOB_TAKER_FEE_EFFECTIVE_AT = "2027-01-01T00:00:00.000Z";

/** Polymarket Perps builder fee as a decimal fraction of executed notional. */
export const POLYMARKET_PERPS_BUILDER_MAX_FEE_RATE = "0.001";
export const POLYMARKET_PERPS_BUILDER_FEE_BPS = 10;

/**
 * Hyperliquid builder fee in tenths of a basis point.
 * f = 100 → 10 bps = 0.10%. Charged only after the user approves the builder fee.
 * Hard cap: 10 bps.
 */
export const HYPERLIQUID_BUILDER_FEE_TENTHS_BP = 100;
export const HYPERLIQUID_BUILDER_FEE_BPS = 10;
export const HYPERLIQUID_BUILDER_FEE_CAP_BPS = 10;
/** Percent string required by Hyperliquid approveBuilderFee (10 bps = 0.1%). */
export const HYPERLIQUID_BUILDER_MAX_FEE_RATE = "0.1%";

export function isZeroBuilderCode(code: string | undefined | null): boolean {
  if (!code) return true;
  return code.toLowerCase() === BYTES32_ZERO;
}

export function resolvePolymarketBuilderCode(
  override?: string | null,
): `0x${string}` {
  const code = (override ?? POLYMARKET_BUILDER_CODE).toLowerCase();
  if (!/^0x[0-9a-f]{64}$/.test(code)) {
    throw new Error("Polymarket builder code must be a 32-byte hex string");
  }
  return code as `0x${string}`;
}

export function polymarketTakerBuilderFeeBps(now: Date = new Date()): number {
  return now.getTime() < Date.parse(POLYMARKET_CLOB_TAKER_FEE_EFFECTIVE_AT)
    ? 0
    : POLYMARKET_CLOB_TAKER_BUILDER_FEE_BPS_FROM_2027;
}

export function polymarketMakerBuilderFeeBps(): number {
  return POLYMARKET_CLOB_MAKER_BUILDER_FEE_BPS;
}

export function hyperliquidBuilderFeeTenthsBp(): number {
  return Math.min(
    HYPERLIQUID_BUILDER_FEE_TENTHS_BP,
    HYPERLIQUID_BUILDER_FEE_CAP_BPS * 10,
  );
}

export function hyperliquidBuilderPayload(): { b: string; f: number } {
  return {
    b: HYPERLIQUID_BUILDER_ADDRESS,
    f: hyperliquidBuilderFeeTenthsBp(),
  };
}

export function polymarketPerpsBuilderPayload(): {
  address: string;
  fee_rate: string;
} {
  return {
    address: POLYMARKET_BUILDER_ADDRESS,
    fee_rate: POLYMARKET_PERPS_BUILDER_MAX_FEE_RATE,
  };
}

export function builderFeeDisclosure(now: Date = new Date()): Record<string, unknown> {
  const takerBps = polymarketTakerBuilderFeeBps(now);
  return {
    polymarketBuilderName: POLYMARKET_BUILDER_NAME,
    polymarketBuilderCode: POLYMARKET_BUILDER_CODE,
    polymarketBuilderAddress: POLYMARKET_BUILDER_ADDRESS,
    hyperliquidBuilderAddress: HYPERLIQUID_BUILDER_ADDRESS,
    polymarketMakerFeeBps: POLYMARKET_CLOB_MAKER_BUILDER_FEE_BPS,
    polymarketTakerFeeBps: takerBps,
    polymarketTakerFeeSchedule:
      "0% through 31 Dec 2026, then 0.25% (25 bps) starting 1 Jan 2027",
    hyperliquidBuilderFeeBps: HYPERLIQUID_BUILDER_FEE_BPS,
    hyperliquidBuilderFeeCapBps: HYPERLIQUID_BUILDER_FEE_CAP_BPS,
    hyperliquidFeeAppliesOnlyAfterApproval: true,
  };
}
