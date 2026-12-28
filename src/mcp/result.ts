import { redactSecrets } from "../util/redact.js";

export function toolResult(data: unknown) {
  const safe = redactSecrets(data);
  return {
    content: [{ type: "text" as const, text: JSON.stringify(safe, null, 2) }],
  };
}

export function toolError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return {
    isError: true,
    content: [{ type: "text" as const, text: message }],
  };
}
