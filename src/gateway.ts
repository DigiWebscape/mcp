import type { McpExecutionContext, McpToolResult } from './types.js';

const REQUEST_TIMEOUT_MS = 60_000;

export function errorResult(message: string): McpToolResult {
  return {
    content: [{ type: 'text', text: JSON.stringify({ error: message }, null, 2) }],
    isError: true
  };
}

/** Runs a tool on the hosted gateway and returns its result unchanged. */
export async function callHostedTool(
  name: string,
  args: Record<string, unknown>,
  context: McpExecutionContext
): Promise<McpToolResult> {
  if (!context.apiKey) {
    return errorResult(`${name} requires a workspace API key. Set DIGIWEBSCAPE_API_KEY and try again.`);
  }

  const baseUrl = (context.apiBaseUrl || 'https://api.digiwebscape.com').replace(/\/$/, '');
  const fetchFn = context.fetchFn || fetch;

  try {
    const response = await fetchFn(`${baseUrl}/v1/mcp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${context.apiKey}`
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });

    const payload = (await response.json().catch(() => null)) as {
      result?: McpToolResult;
      error?: { message?: string };
    } | null;

    if (!response.ok || !payload?.result) {
      return errorResult(payload?.error?.message || `${name} request failed (HTTP ${response.status})`);
    }
    return payload.result;
  } catch (err: unknown) {
    return errorResult((err as Error).message || `${name} execution failed`);
  }
}
