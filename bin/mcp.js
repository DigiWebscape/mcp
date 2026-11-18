#!/usr/bin/env node

/**
 * DigiWebscape MCP Stdio Transport Executable
 * Usage in Cursor / Claude Desktop / Windsurf mcpServers config:
 *   "command": "npx",
 *   "args": ["-y", "@digiwebscape/mcp"]
 */

import { runCli } from '../dist/cli.mjs';

runCli();
