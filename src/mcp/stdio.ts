import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { createPolyhyperServer } from "./create-server.js";

export async function startStdioServer(): Promise<void> {
  serveStdio(() => createPolyhyperServer());
}
