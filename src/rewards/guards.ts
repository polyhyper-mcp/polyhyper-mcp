import { bpsDiff } from "../util/math.js";

export interface DriftSample {
  midpoint: number;
  ts: number;
}

export function driftExceeded(
  samples: DriftSample[],
  currentMid: number,
  maxDriftBps: number,
  windowMs: number,
  now = Date.now(),
): boolean {
  const recent = samples.filter((sample) => now - sample.ts <= windowMs);
  if (!recent.length) return false;
  const baseline = recent[0]?.midpoint ?? currentMid;
  return bpsDiff(currentMid, baseline) > maxDriftBps;
}

export function inventoryBreached(options: {
  marketInventory: number;
  totalInventory: number;
  maxInventory: number;
}): boolean {
  return (
    Math.abs(options.marketInventory) > options.maxInventory ||
    Math.abs(options.totalInventory) > options.maxInventory
  );
}

export function quotePrices(options: {
  midpoint: number;
  maxSpreadCents: number;
  minSpreadBufferBps: number;
  tickSize: number;
}): { bid: number; ask: number; quoteSpreadCents: number } {
  const halfSpread = Math.max(
    options.tickSize,
    (options.maxSpreadCents / 100) * 0.4,
    options.midpoint * (options.minSpreadBufferBps / 10_000),
  );
  const bid = Math.max(options.tickSize, options.midpoint - halfSpread);
  const ask = Math.min(1 - options.tickSize, options.midpoint + halfSpread);
  return {
    bid: Number(bid.toFixed(6)),
    ask: Number(ask.toFixed(6)),
    quoteSpreadCents: ((ask - bid) / 2) * 100,
  };
}
