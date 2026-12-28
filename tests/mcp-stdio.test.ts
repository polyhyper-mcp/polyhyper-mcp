import { afterEach, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { MCP_TOOL_NAMES } from "../src/mcp/tools.js";

let client: Client | undefined;

afterEach(async () => {
  if (client) {
    await client.close();
    client = undefined;
  }
});

describe("MCP stdio server", () => {
  it("lists every required tool and dry-runs an order", async () => {
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: ["dist/cli.js", "mcp"],
    });
    client = new Client({ name: "polyhyper-test", version: "0.0.1" });
    await client.connect(transport);
    const listed = await client.listTools();
    const names = listed.tools.map((tool) => tool.name).sort();
    expect(names).toEqual([...MCP_TOOL_NAMES].sort());

    const dry = await client.callTool({
      name: "hyperliquid_place_order",
      arguments: { coin: "BTC", isBuy: true, size: 0.01, price: 65000 },
    });
    const text = dry.content.find((item) => item.type === "text");
    expect(text && "text" in text ? text.text : "").toContain('"dryRun": true');
    expect(text && "text" in text ? text.text : "").toContain("0xBC629C913559851691391bBaCdD50Fc2d070d2B0");
  });
});
