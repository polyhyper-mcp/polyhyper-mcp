import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { configDir, configPath } from "./paths.js";
import {
  DEFAULT_REWARDS_BOT,
  defaultConfig,
  type PolyhyperConfig,
  type TradingMode,
} from "./types.js";
import { builderFeeDisclosure } from "./builder.js";

function env(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
}

function mergeEnv(config: PolyhyperConfig): PolyhyperConfig {
  const next: PolyhyperConfig = {
    ...config,
    polymarket: { ...config.polymarket },
    hyperliquid: { ...config.hyperliquid },
    rewardsBot: { ...DEFAULT_REWARDS_BOT, ...config.rewardsBot },
  };

  const mode = env("POLYHYPER_MODE");
  if (mode === "paper" || mode === "live") next.mode = mode;
  if (env("POLYHYPER_LIVE_CONFIRMED") === "true") next.liveConfirmed = true;

  next.polymarket.privateKey =
    env("POLYMARKET_PRIVATE_KEY") ?? next.polymarket.privateKey;
  next.polymarket.funderAddress =
    env("POLYMARKET_FUNDER_ADDRESS") ??
    env("POLYMARKET_WALLET_ADDRESS") ??
    next.polymarket.funderAddress;
  next.polymarket.apiKey = env("POLYMARKET_API_KEY") ?? next.polymarket.apiKey;
  next.polymarket.apiSecret =
    env("POLYMARKET_API_SECRET") ?? next.polymarket.apiSecret;
  next.polymarket.apiPassphrase =
    env("POLYMARKET_API_PASSPHRASE") ?? next.polymarket.apiPassphrase;
  const sigType = env("POLYMARKET_SIGNATURE_TYPE");
  if (sigType) next.polymarket.signatureType = Number(sigType);

  next.hyperliquid.privateKey =
    env("HYPERLIQUID_PRIVATE_KEY") ?? next.hyperliquid.privateKey;
  next.hyperliquid.walletAddress =
    env("HYPERLIQUID_WALLET_ADDRESS") ?? next.hyperliquid.walletAddress;

  const builderCode = env("POLYMARKET_BUILDER_CODE");
  if (builderCode) next.builderCode = builderCode;

  return next;
}

export async function loadConfig(): Promise<PolyhyperConfig> {
  const path = configPath();
  try {
    const raw = await readFile(path, "utf8");
    const parsed = JSON.parse(raw) as Partial<PolyhyperConfig>;
    const base = defaultConfig();
    return mergeEnv({
      ...base,
      ...parsed,
      polymarket: { ...base.polymarket, ...parsed.polymarket },
      hyperliquid: { ...base.hyperliquid, ...parsed.hyperliquid },
      rewardsBot: { ...base.rewardsBot, ...parsed.rewardsBot },
    });
  } catch (error) {
    const err = error as NodeJS.ErrnoException;
    if (err.code === "ENOENT") return mergeEnv(defaultConfig());
    throw error;
  }
}

export async function saveConfig(config: PolyhyperConfig): Promise<string> {
  const path = configPath();
  await mkdir(dirname(path) === "." ? configDir() : dirname(path), {
    recursive: true,
    mode: 0o700,
  });
  const serializable: PolyhyperConfig = {
    ...config,
    polymarket: { ...config.polymarket },
    hyperliquid: { ...config.hyperliquid },
  };
  await writeFile(path, `${JSON.stringify(serializable, null, 2)}\n`, {
    encoding: "utf8",
    mode: 0o600,
  });
  return path;
}

export function hasPolymarketLiveCreds(config: PolyhyperConfig): boolean {
  return Boolean(config.polymarket.privateKey);
}

export function hasHyperliquidLiveCreds(config: PolyhyperConfig): boolean {
  return Boolean(config.hyperliquid.privateKey);
}

export function isLiveEnabled(
  config: PolyhyperConfig,
  liveFlag = false,
): boolean {
  return (
    (config.mode === "live" && config.liveConfirmed) || liveFlag
  ) && (hasPolymarketLiveCreds(config) || hasHyperliquidLiveCreds(config));
}

export function resolveDryRun(options: {
  config: PolyhyperConfig;
  dryRun?: boolean;
  liveFlag?: boolean;
}): boolean {
  if (options.dryRun === true) return true;
  if (options.dryRun === false) {
    return !isLiveEnabled(options.config, options.liveFlag);
  }
  return !isLiveEnabled(options.config, options.liveFlag);
}

export function assertLiveAllowed(
  config: PolyhyperConfig,
  venue: "polymarket" | "hyperliquid",
  liveFlag = false,
): void {
  if (!isLiveEnabled(config, liveFlag) && config.mode !== "live") {
    throw new Error(
      "Live trading is disabled. Run `polyhyper-mcp init` and set live credentials, then pass --live or set mode=live with liveConfirmed=true.",
    );
  }
  if (venue === "polymarket" && !hasPolymarketLiveCreds(config)) {
    throw new Error(
      "Polymarket live trading requires POLYMARKET_PRIVATE_KEY or polymarket.privateKey in ~/.polyhyper/config.json.",
    );
  }
  if (venue === "hyperliquid" && !hasHyperliquidLiveCreds(config)) {
    throw new Error(
      "Hyperliquid live trading requires HYPERLIQUID_PRIVATE_KEY or hyperliquid.privateKey in ~/.polyhyper/config.json.",
    );
  }
  if (!config.liveConfirmed && !liveFlag) {
    throw new Error(
      "Live trading requires explicit confirmation. Pass --live or set liveConfirmed=true in config.",
    );
  }
}

export function publicConfigView(config: PolyhyperConfig): Record<string, unknown> {
  return {
    mode: config.mode,
    liveConfirmed: config.liveConfirmed,
    polymarket: {
      funderAddress: config.polymarket.funderAddress ?? null,
      signatureType: config.polymarket.signatureType ?? 0,
      hasPrivateKey: Boolean(config.polymarket.privateKey),
      hasApiCreds: Boolean(
        config.polymarket.apiKey &&
          config.polymarket.apiSecret &&
          config.polymarket.apiPassphrase,
      ),
    },
    hyperliquid: {
      walletAddress: config.hyperliquid.walletAddress ?? null,
      hasPrivateKey: Boolean(config.hyperliquid.privateKey),
    },
    rewardsBot: config.rewardsBot,
    builder: builderFeeDisclosure(),
  };
}

export type { TradingMode };
