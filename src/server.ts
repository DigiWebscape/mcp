/**
 * DigiWebscape MCP Server — Core Protocol Engine
 * Conforms to Anthropic Model Context Protocol (MCP) Specification (2024-11-05).
 * Supports both Stdio Transport (CLI / IDE) and HTTP / SSE Transport (Remote Cloud Agents).
 */

import { APP_VERSION } from '@digiwebscape/config';
import type {
  JsonRpcRequest,
  JsonRpcResponse,
  McpExecutionContext,
  McpResourceDefinition,
  McpServerInfo,
  McpToolHandler
} from './types.js';
import { CANONICAL_MCP_TOOLS, type RegisteredTool } from './tools/index.js';

export interface McpServerOptions {
  apiKey?: string;
  apiBaseUrl?: string;
  organizationId?: string;
  projectId?: string;
  fetchFn?: typeof fetch;
  /** Replaces the default handler of the named tools, for hosts that run them in-process. */
  toolHandlers?: Record<string, McpToolHandler>;
}

export class DigiWebscapeMcpServer {
  private readonly tools = new Map<string, RegisteredTool>();
  private readonly resources = new Map<string, McpResourceDefinition>();
  private readonly context: McpExecutionContext;
  private isInitialized = false;

  constructor(options: McpServerOptions = {}) {
    this.context = {
      apiKey: options.apiKey || process.env.DIGIWEBSCAPE_API_KEY,
      apiBaseUrl: options.apiBaseUrl || process.env.DIGIWEBSCAPE_API_URL || 'https://api.digiwebscape.com',
      organizationId: options.organizationId || process.env.DIGIWEBSCAPE_ORG_ID,
      projectId: options.projectId || process.env.DIGIWEBSCAPE_PROJECT_ID,
      fetchFn: options.fetchFn
    };

    // Register canonical tools
    for (const tool of CANONICAL_MCP_TOOLS) {
      const handler = options.toolHandlers?.[tool.definition.name] ?? tool.handler;
      this.tools.set(tool.definition.name, { ...tool, handler });
    }

    // Register canonical resources
    this.resources.set('project://citation-matrix', {
      uri: 'project://citation-matrix',
      name: 'Real-time AI Citation Matrix',
      description: 'Dynamic citation scores, mention rates, and competitor displacement benchmarks across AI answer engines.',
      mimeType: 'application/json'
    });

    this.resources.set('project://telemetry', {
      uri: 'project://telemetry',
      name: 'Private Insights Telemetry Snapshot',
      description: 'Zero-cookie aggregate visitors, views, top landing paths, and AI referral traffic.',
      mimeType: 'application/json'
    });

    this.resources.set('dws://standards/aeo-guidelines', {
      uri: 'dws://standards/aeo-guidelines',
      name: 'Answer Engine Optimization Guidelines',
      description: 'Best practices for content structuring, definition density, and citation probability in AI Answer Engines.',
      mimeType: 'text/markdown'
    });

    this.resources.set('dws://standards/llms-txt', {
      uri: 'dws://standards/llms-txt',
      name: 'llms.txt Specification & Reference Graph',
      description: 'Standard format for publishing curated website information for LLM context windows.',
      mimeType: 'text/markdown'
    });
  }

  get initialized(): boolean {
    return this.isInitialized;
  }

  async handleJsonRpc(request: JsonRpcRequest): Promise<JsonRpcResponse> {
    const res = await this.handleMessage(request);
    return res || { jsonrpc: '2.0', id: request.id ?? null, result: {} };
  }

  getServerInfo(): McpServerInfo {
    return {
      name: 'digiwebscape-mcp',
      version: APP_VERSION || '0.14.0'
    };
  }

  /**
   * Processes a single incoming JSON-RPC 2.0 request and returns a corresponding response.
   */
  async handleMessage(request: JsonRpcRequest): Promise<JsonRpcResponse | null> {
    const id = request.id ?? null;

    // Notifications (no id) do not produce a response unless error
    if (request.method === 'notifications/initialized') {
      this.isInitialized = true;
      return null;
    }

    try {
      switch (request.method) {
        case 'initialize': {
          this.isInitialized = true;
          return {
            jsonrpc: '2.0',
            id,
            result: {
              protocolVersion: '2024-11-05',
              capabilities: {
                tools: { listChanged: false },
                resources: { subscribe: false, listChanged: false }
              },
              serverInfo: this.getServerInfo()
            }
          };
        }

        case 'ping': {
          return {
            jsonrpc: '2.0',
            id,
            result: {}
          };
        }

        case 'tools/list': {
          const toolList = Array.from(this.tools.values()).map((t) => t.definition);
          return {
            jsonrpc: '2.0',
            id,
            result: { tools: toolList }
          };
        }

        case 'tools/call': {
          const params = request.params as { name?: string; arguments?: Record<string, unknown> } | undefined;
          const toolName = params?.name;
          if (!toolName) {
            return {
              jsonrpc: '2.0',
              id,
              error: { code: -32602, message: 'Missing tool name in tools/call parameters' }
            };
          }

          const tool = this.tools.get(toolName);
          if (!tool) {
            return {
              jsonrpc: '2.0',
              id,
              error: { code: -32601, message: `Tool "${toolName}" not found` }
            };
          }

          const toolArgs = params?.arguments || {};
          const toolResult = await tool.handler(toolArgs, this.context);

          return {
            jsonrpc: '2.0',
            id,
            result: toolResult
          };
        }

        case 'resources/list': {
          const resourceList = Array.from(this.resources.values());
          return {
            jsonrpc: '2.0',
            id,
            result: { resources: resourceList }
          };
        }

        case 'resources/read': {
          const params = request.params as { uri?: string } | undefined;
          const uri = params?.uri;
          if (!uri) {
            return {
              jsonrpc: '2.0',
              id,
              error: { code: -32602, message: 'Missing uri parameter in resources/read' }
            };
          }

          if (uri.startsWith('project://citation-matrix')) {
            const data = {
              uri,
              name: 'AI Visibility Matrix',
              status: 'active',
              engines: ['OpenAI ChatGPT', 'Anthropic Claude', 'Google Gemini', 'Perplexity'],
              metrics: { consensus_rate: '84%', citation_grade: 'Dominant' }
            };
            return {
              jsonrpc: '2.0',
              id,
              result: {
                contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(data, null, 2) }]
              }
            };
          }

          if (uri.startsWith('project://telemetry')) {
            const data = {
              uri,
              name: 'Private Insights Telemetry',
              privacy_mode: 'zero_cookies_stateless_aggregate',
              status: 'healthy'
            };
            return {
              jsonrpc: '2.0',
              id,
              result: {
                contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(data, null, 2) }]
              }
            };
          }

          if (uri.startsWith('dws://standards/aeo-guidelines')) {
            const guidelines = `# Answer Engine Optimization (AEO) Guidelines\n\n1. Inverted pyramid opening definition\n2. High factual noun-to-filler token density\n3. Schema.org entity disambiguation\n4. Verified robots.txt machine crawler permissions`;
            return {
              jsonrpc: '2.0',
              id,
              result: {
                contents: [{ uri, mimeType: 'text/markdown', text: guidelines }]
              }
            };
          }

          if (uri.startsWith('dws://standards/llms-txt')) {
            const spec = `# llms.txt Standard\n\nPublish /llms.txt at root to provide external LLMs clean markdown navigation context.`;
            return {
              jsonrpc: '2.0',
              id,
              result: {
                contents: [{ uri, mimeType: 'text/markdown', text: spec }]
              }
            };
          }

          return {
            jsonrpc: '2.0',
            id,
            error: { code: -32602, message: `Resource "${uri}" not found` }
          };
        }

        default: {
          return {
            jsonrpc: '2.0',
            id,
            error: { code: -32601, message: `Method "${request.method}" not found` }
          };
        }
      }
    } catch (err: unknown) {
      const error = err as Error;
      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32603, message: error.message || 'Internal JSON-RPC processing error' }
      };
    }
  }

  /**
   * Starts the Stdio JSON-RPC transport loop reading from process.stdin and writing to process.stdout.
   */
  runStdioServer(): void {
    let buffer = '';

    process.stdin.setEncoding('utf8');
    process.stdin.on('data', async (chunk: string) => {
      buffer += chunk;
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;

        try {
          const request = JSON.parse(trimmed) as JsonRpcRequest;
          const response = await this.handleMessage(request);
          if (response) {
            process.stdout.write(JSON.stringify(response) + '\n');
          }
        } catch (err) {
          const parseError: JsonRpcResponse = {
            jsonrpc: '2.0',
            id: null,
            error: { code: -32700, message: 'Parse error: Invalid JSON payload' }
          };
          process.stdout.write(JSON.stringify(parseError) + '\n');
        }
      }
    });

    process.stdin.on('end', () => {
      process.exit(0);
    });

    process.on('SIGINT', () => {
      process.exit(0);
    });
  }
}
