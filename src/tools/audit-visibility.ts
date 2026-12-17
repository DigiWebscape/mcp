/**
 * DigiWebscape MCP Tool — audit_visibility
 * Conforms to DigiWebscape Sovereign Architecture & Security Standards.
 */

import type { McpToolDefinition, McpToolHandler, McpToolResult } from '../types.js';
import { callHostedTool, errorResult } from '../gateway.js';

export const auditVisibilityDefinition: McpToolDefinition = {
  name: 'audit_visibility',
  description:
    'Inspect domain AI presence, citation rates, and engine consensus across the 4 external AI Answer Engines (OpenAI ChatGPT, Anthropic Claude, Google Gemini, and Perplexity).',
  inputSchema: {
    type: 'object',
    properties: {
      domain: {
        type: 'string',
        description: 'Target fully-qualified domain name to evaluate (e.g. "acme.com").'
      },
      project_id: {
        type: 'string',
        description: 'Optional project identifier for workspace-scoped benchmark history.'
      },
      focus_queries: {
        type: 'array',
        items: { type: 'string' },
        description: 'Optional target search prompts or buyer queries to evaluate citation share against.'
      }
    },
    required: ['domain']
  }
};

/** Runs on the hosted gateway, which returns the finished result. */
export const auditVisibilityHandler: McpToolHandler = async (args, context): Promise<McpToolResult> => {
  if (!String(args.domain || '').trim()) {
    return errorResult('Domain parameter is required');
  }

  const projectId = String(args.project_id || context.projectId || '').trim();
  return callHostedTool(
    auditVisibilityDefinition.name,
    projectId ? { ...args, project_id: projectId } : args,
    context
  );
};
