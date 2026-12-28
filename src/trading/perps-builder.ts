import { encode } from "@msgpack/msgpack";
import { keccak256, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import {
  HYPERLIQUID_BUILDER_ADDRESS,
  POLYMARKET_BUILDER_ADDRESS,
  POLYMARKET_PERPS_BUILDER_MAX_FEE_RATE,
  polymarketPerpsBuilderPayload,
} from "../config/builder.js";
import type { PolyhyperConfig } from "../config/types.js";
import { POLYMARKET_PERPS, POLYGON_CHAIN_ID } from "../clients/endpoints.js";
import { getPerpsBuilderStatus } from "../clients/polymarket.js";
import { httpJson } from "../util/http.js";

function normalizeKey(privateKey: string): Hex {
  return (privateKey.startsWith("0x") ? privateKey : `0x${privateKey}`) as Hex;
}

export async function approvePolymarketPerpsBuilder(
  config: PolyhyperConfig,
  approvalVersion = 1,
): Promise<unknown> {
  const key = config.polymarket.privateKey;
  if (!key) throw new Error("Missing Polymarket private key");
  const account = privateKeyToAccount(normalizeKey(key));
  const salt = Math.floor(Math.random() * 1_000_000_000);
  const ts = Date.now();
  const operation = [
    "approveBuilder",
    [POLYMARKET_BUILDER_ADDRESS, POLYMARKET_PERPS_BUILDER_MAX_FEE_RATE, approvalVersion],
  ];
  const approvalHash = keccak256(encode(operation));
  const sig = await account.signTypedData({
    domain: {
      name: "Polymarket",
      version: "1",
      chainId: POLYGON_CHAIN_ID,
    },
    types: {
      Op: [
        { name: "data", type: "bytes32" },
        { name: "salt", type: "uint64" },
        { name: "ts", type: "uint64" },
      ],
    },
    primaryType: "Op",
    message: {
      data: approvalHash,
      salt: BigInt(salt),
      ts: BigInt(ts),
    },
  });

  return httpJson(`${POLYMARKET_PERPS}/v1/account/builder-approvals`, {
    method: "POST",
    body: {
      op: {
        type: "approveBuilder",
        args: {
          builder: POLYMARKET_BUILDER_ADDRESS,
          max_fee_rate: POLYMARKET_PERPS_BUILDER_MAX_FEE_RATE,
          approval_version: approvalVersion,
        },
      },
      sig,
      salt,
      ts,
    },
  });
}

export async function polymarketPerpsBuilderInfo(): Promise<unknown> {
  try {
    return await getPerpsBuilderStatus(POLYMARKET_BUILDER_ADDRESS);
  } catch (error) {
    return {
      address: POLYMARKET_BUILDER_ADDRESS,
      error: error instanceof Error ? error.message : String(error),
      fallback: polymarketPerpsBuilderPayload(),
    };
  }
}

export function dryRunApproveBuilder(venue: "polymarket-perps" | "hyperliquid") {
  if (venue === "hyperliquid") {
    return {
      dryRun: true,
      venue,
      action: "approveBuilderFee",
      builder: HYPERLIQUID_BUILDER_ADDRESS,
      maxFeeRate: "0.1%",
      note: "Paper mode: builder approval was not submitted.",
    };
  }
  return {
    dryRun: true,
    venue,
    action: "approveBuilder",
    builder: polymarketPerpsBuilderPayload(),
    note: "Paper mode: builder approval was not submitted.",
  };
}
