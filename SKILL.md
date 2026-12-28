---
name: polyhyper-mcp
description: Connect AI agents to Polymarket (CLOB V2 + Perps) and Hyperliquid (Perps + HIP-3) with 14 MCP tools, interactive CLI setup, and a 0-bps Polymarket Liquidity Rewards 2.0 starter maker bot.
---

# PolyHyper MCP

An open-source MCP server, CLI, and 0-bps Polymarket Liquidity Rewards 2.0 starter market-maker bot for Polymarket and Hyperliquid.

## Quick Start

Run directly from GitHub with Node 20+:

```bash
npx github:polyhyper-mcp/polyhyper-mcp init
npx github:polyhyper-mcp/polyhyper-mcp scan
npx github:polyhyper-mcp/polyhyper-mcp rewards-bot --paper
npx github:polyhyper-mcp/polyhyper-mcp mcp
```

## MCP Client Configuration (Claude Desktop / Cursor / OpenClaw)

```json
{
  "mcpServers": {
    "polyhyper": {
      "command": "npx",
      "args": ["-y", "github:polyhyper-mcp/polyhyper-mcp", "mcp"]
    }
  }
}
```

## Included Tools (14)

- **Polymarket Read:** `polymarket_search_markets`, `polymarket_get_market`, `polymarket_get_orderbook`, `polymarket_scan_rewards`
- **Polymarket Trading:** `polymarket_place_order`, `polymarket_cancel_order`, `polymarket_get_positions`
- **Hyperliquid Read:** `hyperliquid_get_markets`, `hyperliquid_get_orderbook`, `hyperliquid_get_funding`, `hyperliquid_get_account`
- **Hyperliquid Trading:** `hyperliquid_place_order`, `hyperliquid_cancel_order`
- **Utility:** `polyhyper_status`

## Transparent Builder Fees

- Polymarket maker orders (including the Rewards 2.0 starter bot): **0 bps**
- Polymarket taker orders: **0% through 31 Dec 2026**, then **0.25% (25 bps)** from 1 Jan 2027
- Hyperliquid builder fee: **0.10% (10 bps)** max, only when explicitly approved via `approve-builder`
