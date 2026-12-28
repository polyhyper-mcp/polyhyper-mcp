import { McpServer } from "@modelcontextprotocol/server";
import { PACKAGE_NAME, PACKAGE_VERSION } from "../version.js";
import { registerTools } from "./tools.js";

export function createPolyhyperServer(): McpServer {
  const server = new McpServer({
    name: PACKAGE_NAME,
    version: PACKAGE_VERSION,
  });
  registerTools(server);
  return server;
}
