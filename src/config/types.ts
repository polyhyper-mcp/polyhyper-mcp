export type TradingMode = "paper" | "live";

export interface PolymarketCredentials {
  privateKey?: string;
  funderAddress?: string;
  signatureType?: number;
  apiKey?: string;
  apiSecret?: string;
  apiPassphrase?: string;
}

export interface HyperliquidCredentials {
  privateKey?: string;
  walletAddress?: string;
}

export interface RewardsBotConfig {
  maxInventory: number;
  maxDriftBps: number;
  markets: number;
  minSpreadBufferBps: number;
  pollIntervalMs: number;
  driftWindowMs: number;
}

export interface PolyhyperConfig {
  mode: TradingMode;
  liveConfirmed: boolean;
  polymarket: PolymarketCredentials;
  hyperliquid: HyperliquidCredentials;
  rewardsBot: RewardsBotConfig;
  builderCode?: string;
}

export const DEFAULT_REWARDS_BOT: RewardsBotConfig = {
  maxInventory: 200,
  maxDriftBps: 150,
  markets: 3,
  minSpreadBufferBps: 20,
  pollIntervalMs: 5_000,
  driftWindowMs: 15_000,
};

export function defaultConfig(): PolyhyperConfig {
  return {
    mode: "paper",
    liveConfirmed: false,
    polymarket: { signatureType: 0 },
    hyperliquid: {},
    rewardsBot: { ...DEFAULT_REWARDS_BOT },
  };
}
