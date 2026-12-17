/**
 * DigiWebscape MCP Tool — get_campaign_analytics
 * Conforms to DigiWebscape Sovereign Architecture & Security Standards.
 */

import type { McpToolDefinition, McpToolHandler, McpToolResult } from '../types.js';
import type { CampaignStat } from '@digiwebscape/types';
import { ApiClient } from '@digiwebscape/api-client';

export const campaignAnalyticsDefinition: McpToolDefinition = {
  name: 'get_campaign_analytics',
  description:
    'Retrieve aggregated, zero-storage campaign attribution, channel distribution, and conversion metrics for a workspace project.',
  inputSchema: {
    type: 'object',
    properties: {
      project_id: {
        type: 'string',
        description: 'Unique identifier of the project workspace to inspect.'
      },
      timeframe: {
        type: 'string',
        enum: ['24h', '7d', '30d'],
        default: '7d',
        description: 'Evaluation window for campaign rollups.'
      },
      channel: {
        type: 'string',
        enum: ['all', 'email', 'social', 'cpc', 'referral', 'organic'],
        default: 'all',
        description: 'Optional channel medium filter.'
      },
      limit: {
        type: 'integer',
        minimum: 1,
        maximum: 50,
        default: 10,
        description: 'Maximum number of top campaign entries to return.'
      }
    },
    required: ['project_id']
  }
};

export const campaignTelemetryDefinition: McpToolDefinition = {
  ...campaignAnalyticsDefinition,
  name: 'get_campaign_telemetry',
  description:
    'Retrieve zero-PII campaign telemetry, conversion rollups, and channel attribution for a workspace project.'
};

export const campaignAnalyticsHandler: McpToolHandler = async (args, context): Promise<McpToolResult> => {
  const projectId = String(args.project_id || context.projectId || '').trim();
  if (!projectId) {
    return {
      content: [{ type: 'text', text: JSON.stringify({ error: 'project_id parameter is required' }, null, 2) }],
      isError: true
    };
  }

  const timeframe = (args.timeframe === '24h' || args.timeframe === '30d') ? args.timeframe : '7d';
  const channelFilter = String(args.channel || 'all').toLowerCase();
  const limit = Math.min(Math.max(Number(args.limit) || 10, 1), 50);

  const client = new ApiClient({
    baseUrl: context.apiBaseUrl || 'https://api.digiwebscape.com',
    apiKey: context.apiKey || null,
    activeOrganizationId: context.organizationId || null,
    fetch: context.fetchFn
  });

  try {
    const metrics = await client.getInsightsMetrics(projectId, timeframe);
    let campaigns: CampaignStat[] = metrics.campaigns || [];

    if (channelFilter !== 'all') {
      campaigns = campaigns.filter((c: CampaignStat) => (c.medium || '').toLowerCase() === channelFilter);
    }

    const formattedCampaigns = campaigns.slice(0, limit).map((c: CampaignStat) => {
      const visitors = c.visitors || 0;
      const conversions = c.conversions || 0;
      const conversionRate = visitors > 0 ? `${((conversions / visitors) * 100).toFixed(1)}%` : '0.0%';
      return {
        campaign: c.campaign,
        source: c.source,
        medium: c.medium,
        views: c.views,
        visitors,
        conversions,
        conversion_rate: conversionRate
      };
    });

    const totalConversions = campaigns.reduce((acc: number, c: CampaignStat) => acc + (c.conversions || 0), 0);
    const totalCampaignVisitors = campaigns.reduce((acc: number, c: CampaignStat) => acc + (c.visitors || 0), 0);
    const overallConversionRate = totalCampaignVisitors > 0
      ? `${((totalConversions / totalCampaignVisitors) * 100).toFixed(1)}%`
      : '0.0%';

    const resultPayload = {
      project_id: projectId,
      timeframe,
      privacy_guarantee: 'zero_cookies_pure_aggregate',
      active_campaigns_count: campaigns.length,
      overall_conversion_rate: overallConversionRate,
      total_conversions: totalConversions,
      campaigns: formattedCampaigns
    };

    return {
      content: [{ type: 'text', text: JSON.stringify(resultPayload, null, 2) }],
      isError: false
    };
  } catch (err: unknown) {
    const error = err as Error;
    return {
      content: [{ type: 'text', text: JSON.stringify({ error: error.message || 'Failed to retrieve campaign analytics' }, null, 2) }],
      isError: true
    };
  }
};
