import { createHmac } from "node:crypto";
import type { PrivateKeyAccount } from "viem/accounts";
import { httpJson } from "../util/http.js";
import { POLYMARKET_CLOB, POLYGON_CHAIN_ID } from "../clients/endpoints.js";

export interface ClobApiCreds {
  apiKey: string;
  secret: string;
  passphrase: string;
}

const CLOB_AUTH_TYPES = {
  ClobAuth: [
    { name: "address", type: "address" },
    { name: "timestamp", type: "string" },
    { name: "nonce", type: "uint256" },
    { name: "message", type: "string" },
  ],
} as const;

export async function signClobL1(
  account: PrivateKeyAccount,
  timestamp: number,
  nonce = 0,
): Promise<string> {
  return account.signTypedData({
    domain: {
      name: "ClobAuthDomain",
      version: "1",
      chainId: POLYGON_CHAIN_ID,
    },
    types: CLOB_AUTH_TYPES,
    primaryType: "ClobAuth",
    message: {
      address: account.address,
      timestamp: String(timestamp),
      nonce: BigInt(nonce),
      message: "This message attests that I control the given wallet",
    },
  });
}

export async function createOrDeriveApiKey(
  account: PrivateKeyAccount,
): Promise<ClobApiCreds> {
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = await signClobL1(account, timestamp, 0);
  const headers = {
    POLY_ADDRESS: account.address,
    POLY_SIGNATURE: signature,
    POLY_TIMESTAMP: String(timestamp),
    POLY_NONCE: "0",
  };
  try {
    return await httpJson<ClobApiCreds>(`${POLYMARKET_CLOB}/auth/derive-api-key`, {
      headers,
    });
  } catch {
    return httpJson<ClobApiCreds>(`${POLYMARKET_CLOB}/auth/api-key`, {
      method: "POST",
      headers,
    });
  }
}

export function buildPolyHmacSignature(
  secret: string,
  timestamp: number,
  method: string,
  requestPath: string,
  body?: string,
): string {
  const normalized = secret.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  const key = Buffer.from(padded, "base64");
  let message = `${timestamp}${method.toUpperCase()}${requestPath}`;
  if (body !== undefined) message += body;
  const digest = createHmac("sha256", key).update(message).digest("base64");
  return digest.replace(/\+/g, "-").replace(/\//g, "_");
}

export function l2Headers(options: {
  address: string;
  creds: ClobApiCreds;
  method: string;
  requestPath: string;
  body?: string;
  timestamp?: number;
}): Record<string, string> {
  const timestamp = options.timestamp ?? Math.floor(Date.now() / 1000);
  return {
    POLY_ADDRESS: options.address,
    POLY_SIGNATURE: buildPolyHmacSignature(
      options.creds.secret,
      timestamp,
      options.method,
      options.requestPath,
      options.body,
    ),
    POLY_TIMESTAMP: String(timestamp),
    POLY_API_KEY: options.creds.apiKey,
    POLY_PASSPHRASE: options.creds.passphrase,
  };
}
