import { encode } from "@msgpack/msgpack";
import { keccak256, type Hex } from "viem";
import type { PrivateKeyAccount } from "viem/accounts";

function addressToBytes(address: string): Uint8Array {
  const hex = address.startsWith("0x") ? address.slice(2) : address;
  return Uint8Array.from(Buffer.from(hex, "hex"));
}

export function hyperliquidActionHash(
  action: unknown,
  nonce: number,
  vaultAddress: string | null = null,
  expiresAfter: number | null = null,
): Hex {
  const packed = encode(action);
  const nonceBytes = new Uint8Array(8);
  new DataView(nonceBytes.buffer).setBigUint64(0, BigInt(nonce));
  const parts: Uint8Array[] = [packed, nonceBytes];
  if (vaultAddress == null) {
    parts.push(Uint8Array.of(0));
  } else {
    parts.push(Uint8Array.of(1), addressToBytes(vaultAddress));
  }
  if (expiresAfter != null) {
    const exp = new Uint8Array(8);
    new DataView(exp.buffer).setBigUint64(0, BigInt(expiresAfter));
    parts.push(Uint8Array.of(0), exp);
  }
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const data = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    data.set(part, offset);
    offset += part.length;
  }
  return keccak256(data);
}

export async function signL1Action(
  account: PrivateKeyAccount,
  action: unknown,
  nonce: number,
  isMainnet = true,
): Promise<{ r: Hex; s: Hex; v: number }> {
  const connectionId = hyperliquidActionHash(action, nonce);
  const signature = await account.signTypedData({
    domain: {
      name: "Exchange",
      version: "1",
      chainId: 1337,
      verifyingContract: "0x0000000000000000000000000000000000000000",
    },
    types: {
      Agent: [
        { name: "source", type: "string" },
        { name: "connectionId", type: "bytes32" },
      ],
    },
    primaryType: "Agent",
    message: {
      source: isMainnet ? "a" : "b",
      connectionId,
    },
  });
  return splitSignature(signature);
}

export async function signApproveBuilderFee(
  account: PrivateKeyAccount,
  action: {
    type: "approveBuilderFee";
    hyperliquidChain: "Mainnet" | "Testnet";
    signatureChainId: string;
    maxFeeRate: string;
    builder: string;
    nonce: number;
  },
): Promise<{ r: Hex; s: Hex; v: number }> {
  const chainId = Number.parseInt(action.signatureChainId, 16);
  const signature = await account.signTypedData({
    domain: {
      name: "HyperliquidSignTransaction",
      version: "1",
      chainId,
      verifyingContract: "0x0000000000000000000000000000000000000000",
    },
    types: {
      "HyperliquidTransaction:ApproveBuilderFee": [
        { name: "hyperliquidChain", type: "string" },
        { name: "maxFeeRate", type: "string" },
        { name: "builder", type: "address" },
        { name: "nonce", type: "uint64" },
      ],
    },
    primaryType: "HyperliquidTransaction:ApproveBuilderFee",
    message: {
      hyperliquidChain: action.hyperliquidChain,
      maxFeeRate: action.maxFeeRate,
      builder: action.builder as `0x${string}`,
      nonce: BigInt(action.nonce),
    },
  });
  return splitSignature(signature);
}

function splitSignature(signature: Hex): { r: Hex; s: Hex; v: number } {
  const r = `0x${signature.slice(2, 66)}` as Hex;
  const s = `0x${signature.slice(66, 130)}` as Hex;
  const v = Number.parseInt(signature.slice(130, 132), 16);
  return { r, s, v };
}

export function floatToWire(value: number): string {
  const rounded = value.toFixed(8);
  if (Math.abs(Number(rounded) - value) >= 1e-12) {
    throw new Error(`float_to_wire rounding error for ${value}`);
  }
  const normalized = rounded === "-0.00000000" ? "0" : String(Number(rounded));
  return normalized;
}
