/**
 * DigiWebscape MCP Tool — verify_schema_graph
 * Conforms to DigiWebscape Sovereign Architecture & Security Standards.
 */

import type { McpToolDefinition, McpToolHandler, McpToolResult } from '../types.js';
import { isPrivateOrReservedHost } from '@digiwebscape/validation';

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

export const verifySchemaGraphHandler: McpToolHandler = async (args): Promise<McpToolResult> => {
  let targetUrl = String(args.url || '').trim();
  if (!targetUrl) {
    return {
      content: [{ type: 'text', text: JSON.stringify({ error: 'url parameter is required' }, null, 2) }],
      isError: true
    };
  }

  if (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://')) {
    targetUrl = `https://${targetUrl}`;
  }

  try {
    const parsed = new URL(targetUrl);
    if (isPrivateOrReservedHost(parsed.hostname)) {
      return {
        content: [{ type: 'text', text: JSON.stringify({ error: 'Target URL points to a reserved or private host' }, null, 2) }],
        isError: true
      };
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);

    const response = await fetch(targetUrl, {
      method: 'GET',
      headers: {
        'User-Agent': 'DigiWebscapeAudit/1.0 (+https://digiwebscape.com/bot; bot@digiwebscape.com)',
        Accept: 'text/html,application/xhtml+xml'
      },
      signal: controller.signal
    });

    clearTimeout(timeout);

    if (!response.ok) {
      return {
        content: [{ type: 'text', text: JSON.stringify({ error: `HTTP ${response.status} fetching target URL` }, null, 2) }],
        isError: true
      };
    }

    const html = await response.text();

    // Extract JSON-LD script blocks
    const jsonLdRegex = /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
    const schemas: Array<Record<string, unknown>> = [];
    let match;

    while ((match = jsonLdRegex.exec(html)) !== null) {
      try {
        const rawJson = match[1].trim();
        const parsedJson = JSON.parse(rawJson);
        if (Array.isArray(parsedJson)) {
          schemas.push(...parsedJson);
        } else if (parsedJson && typeof parsedJson === 'object') {
          if (Array.isArray(parsedJson['@graph'])) {
            schemas.push(...parsedJson['@graph']);
          } else {
            schemas.push(parsedJson);
          }
        }
      } catch {
        // Invalid JSON inside script block
      }
    }

    const detectedTypes = schemas.map((s) => String(s['@type'] || 'Unknown')).filter(Boolean);
    const hasOrganization = detectedTypes.some((t) => t.toLowerCase() === 'organization');
    const hasWebSite = detectedTypes.some((t) => t.toLowerCase() === 'website');

    const issues: string[] = [];
    if (schemas.length === 0) {
      issues.push('No JSON-LD structured data graph found on page');
    }
    if (!hasOrganization) {
      issues.push('Missing Schema.org Organization entity (limits corporate entity disambiguation in AI models)');
    }
    if (!hasWebSite) {
      issues.push('Missing Schema.org WebSite entity with SearchAction declaration');
    }

    const resultPayload = {
      target_url: targetUrl,
      valid: issues.length === 0,
      graph_count: schemas.length,
      detected_entities: detectedTypes,
      compliance_status: schemas.length > 0 ? (issues.length === 0 ? 'Compliant' : 'Needs Optimization') : 'Non-Compliant',
      issues,
      recommendation: issues.length > 0
        ? 'Inject canonical Schema.org Organization and WebSite JSON-LD definitions into the document head to ensure external AI answer engines disambiguate brand authority.'
        : 'Structured data graph satisfies AI entity disambiguation standards.'
    };

    return {
      content: [{ type: 'text', text: JSON.stringify(resultPayload, null, 2) }],
      isError: false
    };
  } catch (err: unknown) {
    const error = err as Error;
    return {
      content: [{ type: 'text', text: JSON.stringify({ error: error.message || 'Schema graph verification failed' }, null, 2) }],
      isError: true
    };
  }
};
