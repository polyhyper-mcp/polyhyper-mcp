# polyhyper-mcp

Dead-simple **MCP server + CLI + Polymarket Liquidity Rewards 2.0 starter maker bot** for:

- **Polymarket** CLOB V2 and Perps
- **Hyperliquid** Perps and HIP-3

Paper / dry-run mode is on by default. Live orders require credentials and an explicit `--live` flag (or `liveConfirmed: true` in config). Private keys are never logged.

## 60-second quickstart

```bash
npx github:polyhyper-mcp/polyhyper-mcp init --yes
npx github:polyhyper-mcp/polyhyper-mcp scan --rewards
npx github:polyhyper-mcp/polyhyper-mcp rewards-bot --once
npx github:polyhyper-mcp/polyhyper-mcp mcp
```

`init` writes `~/.polyhyper/config.json` in paper mode and prints MCP snippets for Claude Desktop, Cursor, Codex, and OpenClaw.

Requirements: Node.js 20+.

## MCP setup

After `npx github:polyhyper-mcp/polyhyper-mcp init`, add this to Claude Desktop, Cursor, or Codex:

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

Optional Streamable HTTP mode:

```bash
npx github:polyhyper-mcp/polyhyper-mcp mcp --http --port 3333
# Docker / remote bind:
# npx github:polyhyper-mcp/polyhyper-mcp mcp --http --port 3333 --host 0.0.0.0
```

The HTTP listener binds to `127.0.0.1` and validates localhost Host/Origin headers.

## CLI

| Command | What it does |
| --- | --- |
| `polyhyper-mcp init` | Setup wizard, paper by default |
| `polyhyper-mcp mcp` | MCP server (`stdio`, or `--http --port 3333`) |
| `polyhyper-mcp scan --rewards` | Top Rewards 2.0 pools and 15-min markets |
| `polyhyper-mcp scan --funding` | Polymarket Perps + Hyperliquid funding |
| `polyhyper-mcp scan --hip3` | HIP-3 funding and cross-venue compare |
| `polyhyper-mcp rewards-bot` | Paper maker bot around live midpoints |
| `polyhyper-mcp approve-builder` | Approve Hyperliquid / Polymarket Perps builder fees |
| `polyhyper-mcp status` | Show config with secrets omitted |

## MCP tools

| Tool | Purpose |
| --- | --- |
| `polymarket_search_markets` | Search active CLOB markets (volume, liquidity, midpoint, spread, end date) |
| `polymarket_orderbook` | Depth, midpoint, spread, Rewards 2.0 eligibility |
| `polymarket_rewards_scan` | Live Rewards 2.0 pools and 15-min markets with yield score |
| `polymarket_place_order` | CLOB V2 limit order, `dryRun: true` by default |
| `polymarket_cancel_order` | Cancel a CLOB order, `dryRun: true` by default |
| `polymarket_positions` | Data API v2 positions |
| `polymarket_perps_markets` | Live Polymarket Perps markets |
| `polymarket_perps_funding` | Current or historical Polymarket Perps funding |
| `hyperliquid_markets` | Native perps and HIP-3 markets |
| `hyperliquid_funding` | 1h / 8h / annualized Hyperliquid funding |
| `hyperliquid_positions` | Clearinghouse positions |
| `hyperliquid_place_order` | Non-custodial order with builder attribution, `dryRun: true` by default |
| `hyperliquid_cancel_order` | Cancel by coin + oid, `dryRun: true` by default |
| `cross_venue_funding_compare` | Match Polymarket Perps vs Hyperliquid HIP-3 tickers |

## Rewards 2.0 bot safety

```bash
npx github:polyhyper-mcp/polyhyper-mcp rewards-bot --max-inventory 200 --max-drift-bps 150 --markets 3
```

Default behavior:

- Paper mode simulates two-sided post-only quotes around the live midpoint. No keys required.
- Live mode (`--live`) posts real maker quotes only after credentials and live confirmation.
- Midpoint-drift circuit breaker cancels resting quotes if mid moves more than `maxDriftBps` inside the window.
- Per-market and total inventory caps stop new quotes when exposure exceeds `maxInventory`.
- Quotes stay inside the market max-spread with a minimum spread buffer.
- `SIGINT` / `SIGTERM` cancels all open CLOB orders in live mode.

Maker quotes attach the live public CLOB builder code at **0 extra maker bps**.

## Builder fee disclosure

Builder identifiers are public. No builder secrets ship in this repo. Live values live in `src/config/builder.ts`.

| Venue | Attribution | Fee | Approval |
| --- | --- | --- | --- |
| Polymarket builder profile | `polyhyper-mcp` | — | — |
| Polymarket CLOB V2 builder code | `0x095bfa7f49f699a17677a08da97036960be1572e268bf838eea4b51ddf4cebfb` | — | Attach code on the signed order |
| Polymarket builder address | `0xB0082aaBc579EDC9995c574566ccaA5e8ee41FCd` | — | — |
| Polymarket CLOB maker orders, including the Rewards 2.0 bot | Same builder code | **0 bps** | Attach code on maker quotes |
| Polymarket CLOB taker orders | Same builder code | **0% through 31 Dec 2026**, then **0.25% (25 bps) starting 1 Jan 2027** | Attach code on taker orders |
| Polymarket Perps | `0xB0082aaBc579EDC9995c574566ccaA5e8ee41FCd`, `max_fee_rate: "0.001"` | 10 bps | `approveBuilder` / `polyhyper-mcp approve-builder --venue polymarket-perps` |
| Hyperliquid builder address | `0xBC629C913559851691391bBaCdD50Fc2d070d2B0` | — | — |
| Hyperliquid Perps & HIP-3 | `{ b: "0xBC629C913559851691391bBaCdD50Fc2d070d2B0", f: 100 }` | **0.10% (10 bps)**, capped at 10 bps | Charged only after `approveBuilderFee` / `polyhyper-mcp approve-builder --venue hyperliquid` |

If the user has not approved the Hyperliquid builder fee, live orders are submitted **without** builder attribution and tell you to run `polyhyper-mcp approve-builder`. If Hyperliquid still rejects the builder field (for example while the builder wallet holds less than 100 USDC), the order retries without builder attribution.

## Live trading

1. `npx github:polyhyper-mcp/polyhyper-mcp init` and choose live mode, or set env vars from `.env.example`.
2. Confirm live trading in config (`liveConfirmed: true`) or pass `--live`.
3. For Hyperliquid builder fees: `npx github:polyhyper-mcp/polyhyper-mcp approve-builder --live`.

Supported Polymarket signature types: `0` EOA, `1` proxy, `2` Gnosis Safe, `3` POLY_1271 deposit wallet. Non-EOA accounts need `polymarket.funderAddress`.

## Docker

24/7 paper bot:

```bash
docker compose up --build rewards-bot
```

The compose file keeps paper mode on. Live quoting needs credentials and `--live`.

## Registry metadata

- Official MCP Registry: `server.json`
- Smithery: `smithery.yaml`
- Glama: `glama.json`
- npm package name: `polyhyper-mcp`
- GitHub: https://github.com/polyhyper-mcp/polyhyper-mcp

## Development

```bash
npm install
npm run build
npm test
```

## License

MIT
