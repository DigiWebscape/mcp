/**
 * DigiWebscape Platform — Model Context Protocol (MCP) Gateway Types
 * Conforms to Anthropic MCP Protocol Specification (2024-11-05), ADR-009, ADR-018, and AGENTS.md Mandates 1, 2, 7 & 8.
 */

export interface McpToolInputSchema {
  type: 'object';
  properties: Record<string, unknown>;
  required?: string[];
  additionalProperties?: boolean;
}

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: McpToolInputSchema;
}

export interface McpResourceDefinition {
  uri: string;
  name: string;
  description?: string;
  mimeType?: string;
}

export interface McpTextContent {
  type: 'text';
  text: string;
}

export interface McpToolResult {
  content: McpTextContent[];
  isError?: boolean;
}

export interface McpResourceContent {
  uri: string;
  mimeType?: string;
  text?: string;
}

export interface McpServerInfo {
  name: string;
  version: string;
}

export interface McpCapabilities {
  tools?: {
    listChanged?: boolean;
  };
  resources?: {
    subscribe?: boolean;
    listChanged?: boolean;
  };
}

export interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: {
    code: number;
    message: string;
    data?: unknown;
  };
}

export type McpToolHandler = (
  args: Record<string, unknown>,
  context: McpExecutionContext
) => Promise<McpToolResult>;

export type McpResourceHandler = (
  uri: string,
  context: McpExecutionContext
) => Promise<McpResourceContent>;

export interface McpExecutionContext {
  organizationId?: string;
  projectId?: string;
  apiKey?: string;
  apiBaseUrl?: string;
  fetchFn?: typeof fetch;
}
