/**
 * DigiWebscape MCP Tool — analyze_content_aeo
 * Conforms to DigiWebscape Sovereign Architecture & Security Standards.
 */

import type { McpToolDefinition, McpToolHandler, McpToolResult } from '../types.js';
import { callHostedTool, errorResult } from '../gateway.js';

export const analyzeContentAeoDefinition: McpToolDefinition = {
  name: 'analyze_content_aeo',
  description:
    'Scan text or URL content for Answer Engine Optimization (AEO) readiness: definition clarity, inverted pyramid structure, token density, and AI Answer Engine citation probability.',
  inputSchema: {
    type: 'object',
    properties: {
      content: {
        type: 'string',
        description: 'Raw markdown or plain text content to evaluate for AEO clarity and token density.'
      },
      url: {
        type: 'string',
        description: 'Public URL to fetch and analyze if raw content is not provided.'
      }
    }
  }
};

/** Runs on the hosted gateway, which returns the finished result. */
export const analyzeContentAeoHandler: McpToolHandler = async (args, context): Promise<McpToolResult> => {
  if (!String(args.content || '').trim() && !String(args.url || '').trim()) {
    return errorResult('Either content or url must be provided');
  }
  return callHostedTool(analyzeContentAeoDefinition.name, args, context);
};
