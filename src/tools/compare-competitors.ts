/**
 * DigiWebscape MCP Tool — compare_competitors
 * Conforms to DigiWebscape Sovereign Architecture & Security Standards.
 */

import type { McpToolDefinition, McpToolHandler, McpToolResult } from '../types.js';
import type { CompetitorGapIntelligence, CompetitorShareItem, CompetitorGapItem } from '@digiwebscape/types';
import { ApiClient } from '@digiwebscape/api-client';

export const compareCompetitorsDefinition: McpToolDefinition = {
  name: 'compare_competitors',
  description:
    'Measure comparative Citation Share of Voice and competitive displacement across industry rivals in external AI Answer Engines (OpenAI ChatGPT, Anthropic Claude, Google Gemini, and Perplexity).',
  inputSchema: {
    type: 'object',
    properties: {
      project_id: {
        type: 'string',
        description: 'Unique identifier of the project workspace to inspect.'
      },
      competitor_domains: {
        type: 'array',
        items: { type: 'string' },
        description: 'Optional list of competitor domains to benchmark against.'
      }
    },
    required: ['project_id']
  }
};

export const compareCompetitorsHandler: McpToolHandler = async (args, context): Promise<McpToolResult> => {
  const projectId = String(args.project_id || context.projectId || '').trim();
  if (!projectId) {
    return {
      content: [{ type: 'text', text: JSON.stringify({ error: 'project_id parameter is required' }, null, 2) }],
      isError: true
    };
  }

  const client = new ApiClient({
    baseUrl: context.apiBaseUrl || 'https://api.digiwebscape.com',
    apiKey: context.apiKey || null,
    activeOrganizationId: context.organizationId || null,
    fetch: context.fetchFn
  });

  try {
    const intelligence: CompetitorGapIntelligence = await client.getCompetitorGapIntelligence(projectId);

    const resultPayload = {
      project_id: projectId,
      evaluated_answer_engines: ['OpenAI ChatGPT', 'Anthropic Claude', 'Google Gemini', 'Perplexity'],
      target_share_of_voice: `${intelligence.brandShareOfVoice}%`,
      competitor_landscape: intelligence.competitors.map((c: CompetitorShareItem) => ({
        name: c.name,
        domain: c.domain,
        citation_share_percentage: `${c.citationShare}%`,
        recommendation_rate_percentage: `${c.recommendationRate}%`,
        displacement_risk: c.citationShare > intelligence.brandShareOfVoice ? 'High' : 'Moderate'
      })),
      strategic_gap_opportunities: intelligence.gapPrompts.slice(0, 4).map((g: CompetitorGapItem) => ({
        prompt_text: g.promptText,
        category: g.category,
        competitors_mentioned: g.competitorsMentioned,
        opportunity_level: g.opportunity
      }))
    };

    return {
      content: [{ type: 'text', text: JSON.stringify(resultPayload, null, 2) }],
      isError: false
    };
  } catch (err: unknown) {
    const error = err as Error;
    return {
      content: [{ type: 'text', text: JSON.stringify({ error: error.message || 'Competitor gap analysis failed' }, null, 2) }],
      isError: true
    };
  }
};
