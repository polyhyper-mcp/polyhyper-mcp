export const REWARDS_C = 3.0;

export interface RewardScoreInput {
  maxSpreadCents: number;
  spreadCents: number;
  size: number;
  inGameMultiplier?: number;
}

export function orderScore(input: RewardScoreInput): number {
  const v = input.maxSpreadCents;
  const s = input.spreadCents;
  const b = input.inGameMultiplier ?? 1;
  if (v <= 0 || s < 0 || s > v) return 0;
  return ((v - s) / v) ** 2 * b;
}

export function sideScore(
  orders: Array<{ spreadCents: number; size: number }>,
  maxSpreadCents: number,
  inGameMultiplier = 1,
): number {
  return orders.reduce(
    (sum, order) =>
      sum +
      orderScore({
        maxSpreadCents,
        spreadCents: order.spreadCents,
        size: order.size,
        inGameMultiplier,
      }) *
        order.size,
    0,
  );
}

export function minScore(qOne: number, qTwo: number, midpoint: number, c = REWARDS_C): number {
  if (midpoint >= 0.1 && midpoint <= 0.9) {
    return Math.max(Math.min(qOne, qTwo), Math.max(qOne / c, qTwo / c));
  }
  return Math.min(qOne, qTwo);
}

export function twoSidedQuoteScore(options: {
  midpoint: number;
  maxSpreadCents: number;
  quoteSpreadCents: number;
  size: number;
}): { qOne: number; qTwo: number; qMin: number; orderScore: number } {
  const score = orderScore({
    maxSpreadCents: options.maxSpreadCents,
    spreadCents: options.quoteSpreadCents,
    size: options.size,
  });
  const qOne = score * options.size;
  const qTwo = score * options.size;
  return {
    qOne,
    qTwo,
    qMin: minScore(qOne, qTwo, options.midpoint),
    orderScore: score,
  };
}

export function estimateYieldScore(options: {
  dailyPoolUsd: number;
  qMin: number;
  competitiveness?: number;
}): number {
  const competition = Math.max(0, options.competitiveness ?? 0);
  const share = options.qMin / (options.qMin + competition + 1e-9);
  return options.dailyPoolUsd * share;
}

export function priceToCents(priceDelta: number): number {
  return priceDelta * 100;
}

export function eligibleForRewards(options: {
  size: number;
  minSize: number;
  spreadCents: number;
  maxSpreadCents: number;
}): boolean {
  return (
    options.size + 1e-12 >= options.minSize &&
    options.spreadCents <= options.maxSpreadCents + 1e-12
  );
}
