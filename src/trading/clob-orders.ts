import {
  encodeAbiParameters,
  keccak256,
  toHex,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import {
  BYTES32_ZERO,
  POLYMARKET_BUILDER_NAME,
  polymarketMakerBuilderFeeBps,
  polymarketTakerBuilderFeeBps,
  resolvePolymarketBuilderCode,
} from "../config/builder.js";
import type { PolyhyperConfig } from "../config/types.js";
import {
  getClobBook,
  getClobMarket,
} from "../clients/polymarket.js";
import {
  CLOB_CONTRACTS,
  POLYMARKET_CLOB,
  POLYGON_CHAIN_ID,
} from "../clients/endpoints.js";
import { httpJson } from "../util/http.js";
import { createOrDeriveApiKey, l2Headers, type ClobApiCreds } from "./clob-auth.js";
import { limitOrderAmounts } from "./rounding.js";

export type OrderSide = "BUY" | "SELL";
export type OrderType = "GTC" | "FOK" | "GTD" | "FAK";

export interface PlaceClobOrderInput {
  tokenId: string;
  side: OrderSide;
  price: number;
  size: number;
  orderType?: OrderType;
  postOnly?: boolean;
  expiration?: number;
  maker?: boolean;
  builderCode?: string;
}

export interface SignedClobOrder {
  salt: string;
  maker: string;
  signer: string;
  tokenId: string;
  makerAmount: string;
  takerAmount: string;
  expiration: string;
  side: OrderSide;
  signatureType: number;
  timestamp: string;
  metadata: string;
  builder: string;
  signature: string;
}

const ORDER_TYPE_STRING =
  "Order(uint256 salt,address maker,address signer,uint256 tokenId,uint256 makerAmount,uint256 takerAmount,uint8 side,uint8 signatureType,uint256 timestamp,bytes32 metadata,bytes32 builder)";

const ORDER_STRUCT = [
  { name: "salt", type: "uint256" },
  { name: "maker", type: "address" },
  { name: "signer", type: "address" },
  { name: "tokenId", type: "uint256" },
  { name: "makerAmount", type: "uint256" },
  { name: "takerAmount", type: "uint256" },
  { name: "side", type: "uint8" },
  { name: "signatureType", type: "uint8" },
  { name: "timestamp", type: "uint256" },
  { name: "metadata", type: "bytes32" },
  { name: "builder", type: "bytes32" },
] as const;

function randomSalt(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return BigInt(`0x${Buffer.from(bytes).toString("hex")}`).toString();
}

function normalizeKey(privateKey: string): Hex {
  return (privateKey.startsWith("0x") ? privateKey : `0x${privateKey}`) as Hex;
}

export function accountFromConfig(config: PolyhyperConfig): PrivateKeyAccount {
  const key = config.polymarket.privateKey;
  if (!key) throw new Error("Missing Polymarket private key");
  return privateKeyToAccount(normalizeKey(key));
}

export async function resolveClobCreds(
  config: PolyhyperConfig,
  account: PrivateKeyAccount,
): Promise<ClobApiCreds> {
  if (
    config.polymarket.apiKey &&
    config.polymarket.apiSecret &&
    config.polymarket.apiPassphrase
  ) {
    return {
      apiKey: config.polymarket.apiKey,
      secret: config.polymarket.apiSecret,
      passphrase: config.polymarket.apiPassphrase,
    };
  }
  return createOrDeriveApiKey(account);
}

function exchangeForMarket(options: {
  version?: string;
  negRisk?: boolean;
}): { address: Address; domainVersion: string } {
  if (options.version === "v2") {
    return { address: CLOB_CONTRACTS.exchangeV3, domainVersion: "3" };
  }
  if (options.negRisk) {
    return { address: CLOB_CONTRACTS.negRiskExchangeV2, domainVersion: "2" };
  }
  return { address: CLOB_CONTRACTS.exchangeV2, domainVersion: "2" };
}

async function signPoly1271(options: {
  account: PrivateKeyAccount;
  domainVersion: string;
  verifyingContract: Address;
  message: Record<string, unknown>;
}): Promise<string> {
  const orderTypeHash = keccak256(toHex(ORDER_TYPE_STRING));
  const domainTypeHash = keccak256(
    toHex("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"),
  );
  const nameHash = keccak256(toHex("Polymarket CTF Exchange"));
  const versionHash = keccak256(toHex(options.domainVersion));
  const appDomainSep = keccak256(
    encodeAbiParameters(
      [
        { type: "bytes32" },
        { type: "bytes32" },
        { type: "bytes32" },
        { type: "uint256" },
        { type: "address" },
      ],
      [
        domainTypeHash,
        nameHash,
        versionHash,
        BigInt(POLYGON_CHAIN_ID),
        options.verifyingContract,
      ],
    ),
  );
  const msg = options.message;
  const contentsHash = keccak256(
    encodeAbiParameters(
      [
        { type: "bytes32" },
        { type: "uint256" },
        { type: "address" },
        { type: "address" },
        { type: "uint256" },
        { type: "uint256" },
        { type: "uint256" },
        { type: "uint8" },
        { type: "uint8" },
        { type: "uint256" },
        { type: "bytes32" },
        { type: "bytes32" },
      ],
      [
        orderTypeHash,
        BigInt(String(msg.salt)),
        msg.maker as Address,
        msg.signer as Address,
        BigInt(String(msg.tokenId)),
        BigInt(String(msg.makerAmount)),
        BigInt(String(msg.takerAmount)),
        Number(msg.side),
        Number(msg.signatureType),
        BigInt(String(msg.timestamp)),
        msg.metadata as Hex,
        msg.builder as Hex,
      ],
    ),
  );
  const innerSig = await options.account.signTypedData({
    domain: {
      name: "Polymarket CTF Exchange",
      version: options.domainVersion,
      chainId: POLYGON_CHAIN_ID,
      verifyingContract: options.verifyingContract,
    },
    types: {
      TypedDataSign: [
        { name: "contents", type: "Order" },
        { name: "name", type: "string" },
        { name: "version", type: "string" },
        { name: "chainId", type: "uint256" },
        { name: "verifyingContract", type: "address" },
        { name: "salt", type: "bytes32" },
      ],
      Order: ORDER_STRUCT,
    },
    primaryType: "TypedDataSign",
    message: {
      contents: {
        salt: BigInt(String(msg.salt)),
        maker: msg.maker as Address,
        signer: msg.signer as Address,
        tokenId: BigInt(String(msg.tokenId)),
        makerAmount: BigInt(String(msg.makerAmount)),
        takerAmount: BigInt(String(msg.takerAmount)),
        side: Number(msg.side),
        signatureType: Number(msg.signatureType),
        timestamp: BigInt(String(msg.timestamp)),
        metadata: msg.metadata as Hex,
        builder: msg.builder as Hex,
      },
      name: "DepositWallet",
      version: "1",
      chainId: BigInt(POLYGON_CHAIN_ID),
      verifyingContract: msg.signer as Address,
      salt: BYTES32_ZERO,
    },
  });
  const ctLen = ORDER_TYPE_STRING.length;
  const lenHex = ctLen.toString(16).padStart(4, "0");
  return `0x${innerSig.slice(2)}${appDomainSep.slice(2)}${contentsHash.slice(2)}${toHex(ORDER_TYPE_STRING).slice(2)}${lenHex}`;
}

export async function buildSignedClobOrder(options: {
  account: PrivateKeyAccount;
  funder: string;
  signatureType: number;
  tokenId: string;
  side: OrderSide;
  price: number;
  size: number;
  tickSize: string;
  expiration?: number;
  builderCode: string;
  version?: string;
  negRisk?: boolean;
}): Promise<SignedClobOrder> {
  const amounts = limitOrderAmounts(
    options.side,
    options.size,
    options.price,
    options.tickSize,
  );
  const signatureType = options.signatureType;
  const maker = options.funder;
  const signer = signatureType === 3 ? maker : options.account.address;
  const salt = randomSalt();
  const timestamp = Date.now().toString();
  const builder = resolvePolymarketBuilderCode(options.builderCode);
  const expiration = String(options.expiration ?? 0);
  const { address, domainVersion } = exchangeForMarket({
    version: options.version,
    negRisk: options.negRisk,
  });

  const message = {
    salt,
    maker,
    signer,
    tokenId: options.tokenId,
    makerAmount: amounts.makerAmount,
    takerAmount: amounts.takerAmount,
    side: options.side === "BUY" ? 0 : 1,
    signatureType,
    timestamp,
    metadata: BYTES32_ZERO,
    builder,
  };

  let signature: string;
  if (signatureType === 3) {
    signature = await signPoly1271({
      account: options.account,
      domainVersion,
      verifyingContract: address,
      message,
    });
  } else {
    signature = await options.account.signTypedData({
      domain: {
        name: "Polymarket CTF Exchange",
        version: domainVersion,
        chainId: POLYGON_CHAIN_ID,
        verifyingContract: address,
      },
      types: { Order: ORDER_STRUCT },
      primaryType: "Order",
      message: {
        salt: BigInt(salt),
        maker: maker as Address,
        signer: signer as Address,
        tokenId: BigInt(options.tokenId),
        makerAmount: BigInt(amounts.makerAmount),
        takerAmount: BigInt(amounts.takerAmount),
        side: options.side === "BUY" ? 0 : 1,
        signatureType,
        timestamp: BigInt(timestamp),
        metadata: BYTES32_ZERO,
        builder,
      },
    });
  }

  return {
    salt,
    maker,
    signer,
    tokenId: options.tokenId,
    makerAmount: amounts.makerAmount,
    takerAmount: amounts.takerAmount,
    expiration,
    side: options.side,
    signatureType,
    timestamp,
    metadata: BYTES32_ZERO,
    builder,
    signature,
  };
}

export async function placeClobOrder(
  config: PolyhyperConfig,
  input: PlaceClobOrderInput,
): Promise<unknown> {
  const account = accountFromConfig(config);
  const book = await getClobBook(input.tokenId);
  const market = await getClobMarket(book.market);
  const signatureType = config.polymarket.signatureType ?? 0;
  const funder =
    config.polymarket.funderAddress ??
    (signatureType === 0 ? account.address : undefined);
  if (!funder) {
    throw new Error("polymarket.funderAddress is required for non-EOA signature types");
  }
  const signed = await buildSignedClobOrder({
    account,
    funder,
    signatureType,
    tokenId: input.tokenId,
    side: input.side,
    price: input.price,
    size: input.size,
    tickSize: String(book.tick_size ?? market.minimum_tick_size ?? "0.01"),
    expiration: input.expiration,
    builderCode: input.builderCode ?? config.builderCode ?? resolvePolymarketBuilderCode(),
    version: market.version,
    negRisk: Boolean(book.neg_risk ?? market.neg_risk),
  });
  const creds = await resolveClobCreds(config, account);
  const body = JSON.stringify({
    order: signed,
    owner: creds.apiKey,
    orderType: input.orderType ?? "GTC",
    postOnly: input.postOnly ?? Boolean(input.maker),
  });
  return httpJson(`${POLYMARKET_CLOB}/order`, {
    method: "POST",
    headers: l2Headers({
      address: account.address,
      creds,
      method: "POST",
      requestPath: "/order",
      body,
    }),
    body,
  });
}

export async function cancelClobOrder(
  config: PolyhyperConfig,
  orderId: string,
): Promise<unknown> {
  const account = accountFromConfig(config);
  const creds = await resolveClobCreds(config, account);
  const body = JSON.stringify({ orderID: orderId });
  return httpJson(`${POLYMARKET_CLOB}/order`, {
    method: "DELETE",
    headers: l2Headers({
      address: account.address,
      creds,
      method: "DELETE",
      requestPath: "/order",
      body,
    }),
    body,
  });
}

export async function cancelAllClobOrders(config: PolyhyperConfig): Promise<unknown> {
  const account = accountFromConfig(config);
  const creds = await resolveClobCreds(config, account);
  return httpJson(`${POLYMARKET_CLOB}/cancel-all`, {
    method: "DELETE",
    headers: l2Headers({
      address: account.address,
      creds,
      method: "DELETE",
      requestPath: "/cancel-all",
    }),
  });
}

export function dryRunClobOrder(input: PlaceClobOrderInput & { builderCode?: string }) {
  return {
    dryRun: true,
    simulated: true,
    venue: "polymarket-clob-v2",
    order: {
      tokenId: input.tokenId,
      side: input.side,
      price: input.price,
      size: input.size,
      orderType: input.orderType ?? "GTC",
      postOnly: input.postOnly ?? Boolean(input.maker),
      builder: resolvePolymarketBuilderCode(input.builderCode),
      builderName: POLYMARKET_BUILDER_NAME,
      makerFeeBps: polymarketMakerBuilderFeeBps(),
      takerFeeBps: input.maker ? undefined : polymarketTakerBuilderFeeBps(),
    },
    note: "Paper mode: no order was signed or submitted. Maker builder fee is 0 bps.",
  };
}
