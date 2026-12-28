import { decimalPlaces, roundDown, roundUp } from "../util/math.js";

export interface RoundConfig {
  price: number;
  size: number;
  amount: number;
}

export const ROUNDING_CONFIG: Record<string, RoundConfig> = {
  "0.1": { price: 1, size: 2, amount: 3 },
  "0.01": { price: 2, size: 2, amount: 4 },
  "0.005": { price: 3, size: 2, amount: 5 },
  "0.0025": { price: 4, size: 2, amount: 6 },
  "0.001": { price: 3, size: 2, amount: 5 },
  "0.0001": { price: 4, size: 2, amount: 6 },
};

export function roundingForTick(tickSize: string | number): RoundConfig {
  const key = String(tickSize);
  return ROUNDING_CONFIG[key] ?? { price: 2, size: 2, amount: 4 };
}

function roundNormal(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export function toTokenDecimals(value: number): string {
  let scaled = 1_000_000 * value;
  if (decimalPlaces(scaled) > 0) scaled = roundNormal(scaled, 0);
  return String(Math.round(scaled));
}

export function limitOrderAmounts(
  side: "BUY" | "SELL",
  size: number,
  price: number,
  tickSize: string | number,
): { makerAmount: string; takerAmount: string; price: number; size: number } {
  const cfg = roundingForTick(tickSize);
  const rawPrice = roundNormal(price, cfg.price);
  if (side === "BUY") {
    const rawTaker = roundDown(size, cfg.size);
    let rawMaker = rawTaker * rawPrice;
    if (decimalPlaces(rawMaker) > cfg.amount) {
      rawMaker = roundUp(rawMaker, cfg.amount + 4);
    }
    if (decimalPlaces(rawMaker) > cfg.amount) {
      rawMaker = roundDown(rawMaker, cfg.amount);
    }
    return {
      makerAmount: toTokenDecimals(rawMaker),
      takerAmount: toTokenDecimals(rawTaker),
      price: rawPrice,
      size: rawTaker,
    };
  }
  const rawMaker = roundDown(size, cfg.size);
  let rawTaker = rawMaker * rawPrice;
  if (decimalPlaces(rawTaker) > cfg.amount) {
    rawTaker = roundUp(rawTaker, cfg.amount + 4);
  }
  if (decimalPlaces(rawTaker) > cfg.amount) {
    rawTaker = roundDown(rawTaker, cfg.amount);
  }
  return {
    makerAmount: toTokenDecimals(rawMaker),
    takerAmount: toTokenDecimals(rawTaker),
    price: rawPrice,
    size: rawMaker,
  };
}
