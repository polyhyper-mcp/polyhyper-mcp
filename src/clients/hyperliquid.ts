import { httpJson } from "../util/http.js";
import { toNumber } from "../util/math.js";
import { HYPERLIQUID_INFO } from "./endpoints.js";

export interface HlUniverseAsset {
  name: string;
  szDecimals: number;
  maxLeverage: number;
  isDelisted?: boolean;
}

export interface HlAssetCtx {
  markPx?: string;
  midPx?: string | null;
  oraclePx?: string;
  funding?: string;
  openInterest?: string;
  dayNtlVlm?: string;
  premium?: string;
}

export interface HlPerpDex {
  name: string;
  fullName?: string;
  deployer?: string;
}

export interface HlMarketRow {
  coin: string;
  dex: string;
  hip3: boolean;
  assetId: number;
  szDecimals: number;
  maxLeverage: number;
  mid: number;
  mark: number;
  oracle: number;
  openInterest: number;
  fundingHourly: number;
  funding8h: number;
  fundingAnnualized: number;
  dayNotionalVolume: number;
}

async function info<T>(body: Record<string, unknown>): Promise<T> {
  return httpJson<T>(HYPERLIQUID_INFO, { method: "POST", body });
}

export async function getPerpDexs(): Promise<Array<HlPerpDex | null>> {
  return info<Array<HlPerpDex | null>>({ type: "perpDexs" });
}

export async function getMetaAndAssetCtxs(dex = ""): Promise<
  [{ universe: HlUniverseAsset[] }, HlAssetCtx[]]
> {
  const body: Record<string, unknown> = { type: "metaAndAssetCtxs" };
  if (dex) body.dex = dex;
  return info(body);
}

export async function getClearinghouseState(
  user: string,
  dex = "",
): Promise<unknown> {
  const body: Record<string, unknown> = { type: "clearinghouseState", user };
  if (dex) body.dex = dex;
  return info(body);
}

export async function getMaxBuilderFee(user: string, builder: string): Promise<number> {
  const result = await info<number | string>({
    type: "maxBuilderFee",
    user,
    builder,
  });
  return toNumber(result);
}

export function hip3AssetId(perpDexIndex: number, indexInMeta: number): number {
  return 100_000 + perpDexIndex * 10_000 + indexInMeta;
}

function toMarketRow(
  asset: HlUniverseAsset,
  ctx: HlAssetCtx | undefined,
  dex: string,
  hip3: boolean,
  assetId: number,
): HlMarketRow {
  const hourly = toNumber(ctx?.funding);
  return {
    coin: asset.name,
    dex,
    hip3,
    assetId,
    szDecimals: asset.szDecimals,
    maxLeverage: asset.maxLeverage,
    mid: toNumber(ctx?.midPx ?? ctx?.markPx),
    mark: toNumber(ctx?.markPx),
    oracle: toNumber(ctx?.oraclePx),
    openInterest: toNumber(ctx?.openInterest),
    fundingHourly: hourly,
    funding8h: hourly * 8,
    fundingAnnualized: hourly * 24 * 365,
    dayNotionalVolume: toNumber(ctx?.dayNtlVlm),
  };
}

export async function listHyperliquidMarkets(options: {
  includeHip3?: boolean;
  hip3LimitDexs?: number;
} = {}): Promise<HlMarketRow[]> {
  const includeHip3 = options.includeHip3 ?? true;
  const [meta, ctxs] = await getMetaAndAssetCtxs("");
  const rows: HlMarketRow[] = [];
  meta.universe.forEach((asset, index) => {
    if (asset.isDelisted) return;
    rows.push(toMarketRow(asset, ctxs[index], "", false, index));
  });

  if (!includeHip3) return rows;

  const dexs = await getPerpDexs();
  const hip3Dexs = dexs
    .map((dex, index) => ({ dex, index }))
    .filter((item): item is { dex: HlPerpDex; index: number } => Boolean(item.dex?.name));
  const limited = hip3Dexs.slice(0, options.hip3LimitDexs ?? hip3Dexs.length);

  for (const { dex, index } of limited) {
    try {
      const [hipMeta, hipCtxs] = await getMetaAndAssetCtxs(dex.name);
      hipMeta.universe.forEach((asset, assetIndex) => {
        if (asset.isDelisted) return;
        rows.push(
          toMarketRow(
            asset,
            hipCtxs[assetIndex],
            dex.name,
            true,
            hip3AssetId(index, assetIndex),
          ),
        );
      });
    } catch {
      // Skip a single HIP-3 dex if the public API is briefly unavailable.
    }
  }
  return rows;
}

export async function resolveHyperliquidAsset(coin: string): Promise<HlMarketRow> {
  const markets = await listHyperliquidMarkets({ includeHip3: true });
  const needle = coin.trim();
  const found =
    markets.find((m) => m.coin.toLowerCase() === needle.toLowerCase()) ??
    markets.find((m) => m.coin.toLowerCase().endsWith(`:${needle.toLowerCase()}`));
  if (!found) {
    throw new Error(`Unknown Hyperliquid market: ${coin}`);
  }
  return found;
}
