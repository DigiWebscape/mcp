/**
 * DigiWebscape MCP Gateway CLI Runner
 * Entrypoint for local developer IDEs (Claude Desktop, Cursor, Windsurf, Antigravity) via Stdio.
 */

import { pathToFileURL } from 'node:url';
import { DigiWebscapeMcpServer } from './server.js';

export function runCli(): void {
  const server = new DigiWebscapeMcpServer();
  server.runStdioServer();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCli();
}
