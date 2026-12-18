/**
 * DigiWebscape MCP Tool — get_telemetry_summary
 * Conforms to DigiWebscape Sovereign Architecture & Security Standards.
 */

import type { McpToolDefinition, McpToolHandler, McpToolResult } from '../types.js';
import { ApiClient } from '@digiwebscape/api-client';

export const telemetrySummaryDefinition: McpToolDefinition = {
  name: 'get_telemetry_summary',
  description:
    'Retrieve zero-cookie, stateless Private Insights analytics, unique visitors, total pageviews, top landing paths, and AI answer engine referral traffic.',
  inputSchema: {
    type: 'object',
    properties: {
      project_id: {
        type: 'string',
        description: 'Target workspace project identifier to inspect.'
      },
      timeframe: {
        type: 'string',
        enum: ['24h', '7d', '30d'],
        default: '7d',
        description: 'Evaluation window for aggregated telemetry.'
      }
    },
    required: ['project_id']
  }
};

/** "1m 05s" -> 65; anything else (such as "—" when not measured) -> null. */
function durationToSeconds(value: string | undefined): number | null {
  const match = /^(\d+)m (\d+)s$/.exec(String(value ?? '').trim());
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

/** "42.5%" -> 42.5; anything else -> null. */
function percentToNumber(value: string | undefined): number | null {
  const text = String(value ?? '').trim();
  const number = Number.parseFloat(text);
  return text.endsWith('%') && Number.isFinite(number) ? number : null;
}

export const telemetrySummaryHandler: McpToolHandler = async (args, context): Promise<McpToolResult> => {
  const projectId = String(args.project_id || context.projectId || '').trim();
  if (!projectId) {
    return {
      content: [{ type: 'text', text: JSON.stringify({ error: 'project_id parameter is required' }, null, 2) }],
      isError: true
    };
  }

  const timeframe = (args.timeframe === '24h' || args.timeframe === '30d') ? args.timeframe : '7d';

  const client = new ApiClient({
    baseUrl: context.apiBaseUrl || 'https://api.digiwebscape.com',
    apiKey: context.apiKey || null,
    activeOrganizationId: context.organizationId || null,
    fetch: context.fetchFn
  });

  try {
    const metrics = await client.getInsightsMetrics(projectId, timeframe);

    const resultPayload = {
      project_id: projectId,
      timeframe,
      privacy_architecture: 'zero_cookies_stateless_aggregate',
      compliance_guarantee: 'GDPR Article 11(2) Stateless Telemetry Exemption',
      unique_visitors: metrics.uniqueVisitors,
      total_pageviews: metrics.totalPageviews,
      // Numbers, or null when there is not yet enough data to measure them.
      average_session_duration_sec: durationToSeconds(metrics.avgDuration),
      bounce_rate_percent: percentToNumber(metrics.bounceRate),
      top_landing_paths: (metrics.topPages || []).slice(0, 5),
      ai_referral_sources: (metrics.trafficSources || []).slice(0, 5)
    };

    return {
      content: [{ type: 'text', text: JSON.stringify(resultPayload, null, 2) }],
      isError: false
    };
  } catch (err: unknown) {
    const error = err as Error;
    return {
      content: [{ type: 'text', text: JSON.stringify({ error: error.message || 'Failed to retrieve telemetry summary' }, null, 2) }],
      isError: true
    };
  }
};
