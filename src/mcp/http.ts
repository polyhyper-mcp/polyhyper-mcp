import { createServer } from "node:http";
import { createMcpHandler } from "@modelcontextprotocol/server";
import {
  localhostHostValidation,
  localhostOriginValidation,
  toNodeHandler,
} from "@modelcontextprotocol/node";
import { createPolyhyperServer } from "./create-server.js";

export async function startHttpServer(port = 3333, host = "127.0.0.1"): Promise<void> {
  const localOnly = host === "127.0.0.1" || host === "localhost";
  const handler = createMcpHandler(() => createPolyhyperServer());
  const nodeHandler = toNodeHandler(handler);
  const validateHost = localhostHostValidation();
  const validateOrigin = localhostOriginValidation();

  const server = createServer((req, res) => {
    if (req.url === "/health") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true, service: "polyhyper-mcp" }));
      return;
    }
    if (localOnly && (!validateHost(req, res) || !validateOrigin(req, res))) return;
    void nodeHandler(req, res);
  });

  await new Promise<void>((resolve) => {
    server.listen(port, host, () => {
      console.error(`polyhyper-mcp Streamable HTTP listening on http://${host}:${port}/mcp`);
      resolve();
    });
  });
}
