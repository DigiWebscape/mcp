/**
 * DigiWebscape MCP Tool — verify_schema_graph
 * Conforms to DigiWebscape Sovereign Architecture & Security Standards.
 */

import type { McpToolDefinition, McpToolHandler, McpToolResult } from '../types.js';
import { callHostedTool, errorResult } from '../gateway.js';

export const verifySchemaGraphDefinition: McpToolDefinition = {
  name: 'verify_schema_graph',
  description:
    'Inspect and validate Schema.org JSON-LD graph disambiguation and machine-extraction readiness for AI Answer Engines.',
  inputSchema: {
    type: 'object',
    properties: {
      url: {
        type: 'string',
        description: 'Public URL of the web page to inspect for structured data graphs (e.g. "https://example.com").'
      }
    },
    required: ['url']
  }
};

/** Runs on the hosted gateway, which returns the finished result. */
export const verifySchemaGraphHandler: McpToolHandler = async (args, context): Promise<McpToolResult> => {
  if (!String(args.url || '').trim()) {
    return errorResult('url parameter is required');
  }
  return callHostedTool(verifySchemaGraphDefinition.name, args, context);
};
