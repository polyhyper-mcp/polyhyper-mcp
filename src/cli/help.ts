export const HELP_TEXT = `polyhyper-mcp — Polymarket + Hyperliquid MCP server, CLI, and Rewards 2.0 starter bot

Usage:
  polyhyper-mcp init [--yes]
  polyhyper-mcp mcp [--http] [--port 3333] [--host 127.0.0.1]
  polyhyper-mcp scan [--rewards | --funding | --hip3]
  polyhyper-mcp rewards-bot [--live] [--max-inventory 200] [--max-drift-bps 150] [--markets 3] [--once]
  polyhyper-mcp approve-builder [--venue hyperliquid|polymarket-perps|all] [--live]
  polyhyper-mcp status

Safety:
  Paper / dry-run mode is the default. Live trading requires credentials plus --live
  or config.liveConfirmed=true. Private keys are never printed.
`;
