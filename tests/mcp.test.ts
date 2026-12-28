import { describe, expect, it } from "vitest";
import { createPolyhyperServer } from "../src/mcp/create-server.js";
import { MCP_TOOL_NAMES } from "../src/mcp/tools.js";

describe("MCP tool registration", () => {
  it("registers every required tool name", () => {
    expect(MCP_TOOL_NAMES).toEqual([
      "polymarket_search_markets",
      "polymarket_orderbook",
      "polymarket_rewards_scan",
      "polymarket_place_order",
      "polymarket_cancel_order",
      "polymarket_positions",
      "polymarket_perps_markets",
      "polymarket_perps_funding",
      "hyperliquid_markets",
      "hyperliquid_funding",
      "hyperliquid_positions",
      "hyperliquid_place_order",
      "hyperliquid_cancel_order",
      "cross_venue_funding_compare",
    ]);
  });

  it("creates an MCP server with the registered tools", () => {
    const server = createPolyhyperServer();
    expect(server).toBeTruthy();
    const registered =
      (server as unknown as { _registeredTools?: Record<string, unknown> })._registeredTools ??
      (server as unknown as { registeredTools?: Record<string, unknown> }).registeredTools;
    if (registered) {
      for (const name of MCP_TOOL_NAMES) {
        expect(registered[name]).toBeTruthy();
      }
    }
  });
});
