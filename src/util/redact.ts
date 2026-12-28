const SECRET_KEY_PATTERN =
  /(private[_-]?key|secret|passphrase|mnemonic|seed|api[_-]?secret|authorization)/i;

const HEX_KEY_PATTERN = /\b(?:0x)?[a-fA-F0-9]{64}\b/g;

export function redactSecrets(value: unknown): unknown {
  if (typeof value === "string") {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactSecrets(item));
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
      if (SECRET_KEY_PATTERN.test(key) && nested) {
        out[key] = "[redacted]";
      } else {
        out[key] = redactSecrets(nested);
      }
    }
    return out;
  }
  return value;
}

export function redactText(text: string): string {
  return text.replace(HEX_KEY_PATTERN, (match) =>
    match.startsWith("0x") || match.startsWith("0X") ? "0x[redacted-key]" : "[redacted-key]",
  );
}

export function maskAddress(address: string | undefined): string {
  if (!address) return "(none)";
  if (address.length < 12) return address;
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}
