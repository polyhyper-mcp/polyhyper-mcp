import { privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import type { Hex } from "viem";
import {
  HYPERLIQUID_BUILDER_ADDRESS,
  HYPERLIQUID_BUILDER_MAX_FEE_RATE,
  hyperliquidBuilderPayload,
} from "../config/builder.js";
import type { PolyhyperConfig } from "../config/types.js";
import { HYPERLIQUID_EXCHANGE } from "../clients/endpoints.js";
import {
  getMaxBuilderFee,
  resolveHyperliquidAsset,
} from "../clients/hyperliquid.js";
import { httpJson } from "../util/http.js";
import {
  floatToWire,
  signApproveBuilderFee,
  signL1Action,
} from "./hyperliquid-sign.js";

export interface PlaceHlOrderInput {
  coin: string;
  isBuy: boolean;
  size: number;
  price: number;
  reduceOnly?: boolean;
  tif?: "Gtc" | "Ioc" | "Alo";
  attachBuilder?: boolean;
}

function normalizeKey(privateKey: string): Hex {
  return (privateKey.startsWith("0x") ? privateKey : `0x${privateKey}`) as Hex;
}

export function hlAccountFromConfig(config: PolyhyperConfig): PrivateKeyAccount {
  const key = config.hyperliquid.privateKey;
  if (!key) throw new Error("Missing Hyperliquid private key");
  return privateKeyToAccount(normalizeKey(key));
}

export function hlUserAddress(config: PolyhyperConfig, account?: PrivateKeyAccount): string {
  return (
    config.hyperliquid.walletAddress ??
    account?.address ??
    hlAccountFromConfig(config).address
  );
}

function isBuilderRejection(payload: unknown): boolean {
  const text = JSON.stringify(payload).toLowerCase();
  return (
    text.includes("builder") &&
    (text.includes("approv") ||
      text.includes("fee") ||
      text.includes("insufficient") ||
      text.includes("reject") ||
      text.includes("100"))
  );
}

async function postExchange(body: unknown): Promise<unknown> {
  return httpJson(HYPERLIQUID_EXCHANGE, { method: "POST", body });
}

export async function placeHyperliquidOrder(
  config: PolyhyperConfig,
  input: PlaceHlOrderInput,
): Promise<unknown> {
  const account = hlAccountFromConfig(config);
  const market = await resolveHyperliquidAsset(input.coin);
  const orderWire = {
    a: market.assetId,
    b: input.isBuy,
    p: floatToWire(input.price),
    s: floatToWire(input.size),
    r: Boolean(input.reduceOnly),
    t: { limit: { tif: input.tif ?? "Gtc" } },
  };

  let attachBuilder = input.attachBuilder !== false;
  let approvalWarning: string | undefined;
  if (attachBuilder) {
    try {
      const status = await hyperliquidBuilderStatus(config);
      if (!status.approved) {
        attachBuilder = false;
        approvalWarning =
          "Hyperliquid builder fee is charged only after approval. Order submitted without builder attribution. Run `polyhyper-mcp approve-builder` to approve the 10 bps builder fee.";
      }
    } catch {
      // If the approval query fails, try attaching the builder and fall back on rejection.
    }
  }
  const nonce = Date.now();
  const action: Record<string, unknown> = {
    type: "order",
    orders: [orderWire],
    grouping: "na",
  };
  if (attachBuilder) action.builder = hyperliquidBuilderPayload();

  const signature = await signL1Action(account, action, nonce, true);
  const first = await postExchange({ action, nonce, signature });

  if (!attachBuilder && approvalWarning) {
    return {
      builderAttached: false,
      warning: approvalWarning,
      result: first,
    };
  }

  if (attachBuilder && isBuilderRejection(first)) {
    const retryNonce = Date.now();
    const fallbackAction = {
      type: "order",
      orders: [orderWire],
      grouping: "na",
    };
    const retrySig = await signL1Action(account, fallbackAction, retryNonce, true);
    const retry = await postExchange({
      action: fallbackAction,
      nonce: retryNonce,
      signature: retrySig,
    });
    return {
      builderFallback: true,
      warning:
        "Hyperliquid rejected the builder field. Order retried without builder attribution. Run `polyhyper-mcp approve-builder` after the builder wallet holds at least 100 USDC.",
      firstAttempt: first,
      result: retry,
    };
  }

  return first;
}

export async function cancelHyperliquidOrder(
  config: PolyhyperConfig,
  coin: string,
  oid: number,
): Promise<unknown> {
  const account = hlAccountFromConfig(config);
  const market = await resolveHyperliquidAsset(coin);
  const nonce = Date.now();
  const action = {
    type: "cancel",
    cancels: [{ a: market.assetId, o: oid }],
  };
  const signature = await signL1Action(account, action, nonce, true);
  return postExchange({ action, nonce, signature });
}

export async function approveHyperliquidBuilder(
  config: PolyhyperConfig,
): Promise<unknown> {
  const account = hlAccountFromConfig(config);
  const nonce = Date.now();
  const action = {
    type: "approveBuilderFee" as const,
    hyperliquidChain: "Mainnet" as const,
    signatureChainId: "0xa4b1",
    maxFeeRate: HYPERLIQUID_BUILDER_MAX_FEE_RATE,
    builder: HYPERLIQUID_BUILDER_ADDRESS,
    nonce,
  };
  const signature = await signApproveBuilderFee(account, action);
  return postExchange({ action, nonce, signature });
}

export async function hyperliquidBuilderStatus(
  config: PolyhyperConfig,
): Promise<{ approvedTenthsBp: number; requiredTenthsBp: number; approved: boolean }> {
  const account = config.hyperliquid.privateKey
    ? hlAccountFromConfig(config)
    : undefined;
  const user = hlUserAddress(config, account);
  const approvedTenthsBp = await getMaxBuilderFee(user, HYPERLIQUID_BUILDER_ADDRESS);
  return {
    approvedTenthsBp,
    requiredTenthsBp: 100,
    approved: approvedTenthsBp >= 100,
  };
}

export function dryRunHyperliquidOrder(input: PlaceHlOrderInput) {
  return {
    dryRun: true,
    simulated: true,
    venue: "hyperliquid",
    order: {
      coin: input.coin,
      isBuy: input.isBuy,
      size: input.size,
      price: input.price,
      reduceOnly: Boolean(input.reduceOnly),
      tif: input.tif ?? "Gtc",
      builder: hyperliquidBuilderPayload(),
    },
    note: "Paper mode: no order was signed or submitted. Live Hyperliquid orders attach the 10 bps builder fee only after `polyhyper-mcp approve-builder`.",
  };
}
