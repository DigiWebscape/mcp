/**
 * DigiWebscape Platform MCP Tool — atp_product_query
 * Conforms to ADR-009, ADR-012, ADR-045, and AGENTS.md Mandates 1, 2, 7 & 10.
 * Canonical implementation of Agent Transaction Protocol (ATP/1.0).
 */

import type { McpToolDefinition, McpToolHandler, McpToolResult } from '../types.js';

export const atpProductQueryDefinition: McpToolDefinition = {
  name: 'atp_product_query',
  description:
    'Query Agent Transaction Protocol (ATP/1.0) discoverable product catalog, pricing, and reservation lock schemas for autonomous machine purchasing.',
  inputSchema: {
    type: 'object',
    properties: {
      query: {
        type: 'string',
        description: 'Optional product search term (e.g. "audit", "subscription", "diagnostic").'
      },
      category: {
        type: 'string',
        description: 'Optional product category filter.'
      }
    }
  }
};

export const atpProductQueryHandler: McpToolHandler = async (args, context): Promise<McpToolResult> => {
  const searchTerm = String(args.query || '').trim().toLowerCase();
  const apiBaseUrl = context.apiBaseUrl || 'https://api.digiwebscape.com';

  try {
    const res = await fetch(`${apiBaseUrl.replace(/\/$/, '')}/v1/atp`, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'User-Agent': 'DigiWebscapeMcpClient/1.0 (ATP/1.0)'
      }
    });

    if (!res.ok) {
      return {
        content: [{ type: 'text', text: JSON.stringify({ error: `ATP endpoint returned HTTP ${res.status}` }, null, 2) }],
        isError: true
      };
    }

    const manifest = (await res.json()) as {
      atp_version?: string;
      acp_version?: string;
      merchant: string;
      currency: string;
      catalog: Array<{ id: string; name: string; description: string; price: number; currency: string; in_stock: boolean }>;
      reservation_ttl_seconds: number;
      endpoints: Record<string, string>;
    };

    let catalog = manifest.catalog || [];
    if (searchTerm) {
      catalog = catalog.filter(
        (p) => p.name.toLowerCase().includes(searchTerm) || p.description.toLowerCase().includes(searchTerm)
      );
    }

    const resultPayload = {
      atp_version: manifest.atp_version || '1.0',
      merchant: manifest.merchant || 'DigiWebscape',
      currency: manifest.currency || 'USD',
      reservation_lock_ttl_seconds: manifest.reservation_ttl_seconds || 900,
      checkout_architecture: 'Headless Zero-Cookie Programmatic Checkout with Ephemeral Reservation Lock (ATP/1.0)',
      reservation_endpoint: manifest.endpoints?.reserve || '/v1/atp/orders/reserve',
      products_available: catalog
    };

    return {
      content: [{ type: 'text', text: JSON.stringify(resultPayload, null, 2) }],
      isError: false
    };
  } catch (err: unknown) {
    const error = err as Error;
    return {
      content: [{ type: 'text', text: JSON.stringify({ error: error.message || 'Failed to query ATP product catalog' }, null, 2) }],
      isError: true
    };
  }
};
