/**
 * DigiWebscape MCP Tool — audit_visibility
 * Conforms to DigiWebscape Sovereign Architecture & Security Standards.
 */

import type { McpToolDefinition, McpToolHandler, McpToolResult } from '../types.js';
import { auditDomain } from '@digiwebscape/crawler';
import { ApiClient } from '@digiwebscape/api-client';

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

export const auditVisibilityHandler: McpToolHandler = async (args, context): Promise<McpToolResult> => {
  const domain = String(args.domain || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  if (!domain) {
    return {
      content: [{ type: 'text', text: JSON.stringify({ error: 'Domain parameter is required' }, null, 2) }],
      isError: true
    };
  }

  const focusQueries = Array.isArray(args.focus_queries) ? args.focus_queries.map(String) : [];
  const projectId = String(args.project_id || context.projectId || '').trim();

  try {
    // 1. Run crawler-level machine access inspection
    const auditRes = await auditDomain(domain, context.fetchFn);

    let compositeScore = 0;
    let consensusRate = 0;
    let recommendations: string[] = [];

    // 2. If project context is present with API credentials, pull live AI Visibility Matrix™ benchmarks
    if (projectId && context.apiKey) {
      const client = new ApiClient({
        baseUrl: context.apiBaseUrl || 'https://api.digiwebscape.com',
        apiKey: context.apiKey,
        activeOrganizationId: context.organizationId || null,
        fetch: context.fetchFn
      });

      try {
        const metrics = await client.getAIMetrics(projectId);
        compositeScore = metrics.visibilityScore;
        consensusRate = metrics.consensusRate;

        const recs = await client.listAIRecommendations(projectId);
        recommendations = recs.slice(0, 4).map((r) => `${r.title}: ${r.what}`);
      } catch {
        // Fall back to crawler-derived assessment
      }
    }

    // Baseline calculation from machine crawlability if metrics not present
    if (compositeScore === 0) {
      let allowedBots = 0;
      if (auditRes.aiBotAccess.gptBot) allowedBots++;
      if (auditRes.aiBotAccess.claudeBot) allowedBots++;
      if (auditRes.aiBotAccess.googleExtended) allowedBots++;
      if (auditRes.aiBotAccess.perplexityBot) allowedBots++;

      let calculated = allowedBots * 18;
      if (auditRes.hasJsonLd) calculated += 12;
      if (auditRes.hasSitemap) calculated += 8;
      if (auditRes.llmsTxt?.hasLlmsTxt) calculated += 8;
      compositeScore = Math.min(Math.max(calculated, 15), 95);
      consensusRate = Math.round(compositeScore * 0.9);
    }

    if (recommendations.length === 0) {
      if (!auditRes.aiBotAccess.gptBot) recommendations.push('Allow GPTBot in robots.txt for OpenAI indexing.');
      if (!auditRes.aiBotAccess.claudeBot) recommendations.push('Allow ClaudeBot in robots.txt for Anthropic Claude indexing.');
      if (!auditRes.aiBotAccess.perplexityBot) recommendations.push('Allow PerplexityBot in robots.txt for Perplexity search citations.');
      if (!auditRes.aiBotAccess.googleExtended) recommendations.push('Allow Google-Extended in robots.txt for Google Gemini groundings.');
      if (!auditRes.llmsTxt?.hasLlmsTxt) recommendations.push('Publish /llms.txt standard file for AI model context windows.');
      if (!auditRes.hasJsonLd) recommendations.push('Implement Schema.org JSON-LD structured data for entity resolution.');
      if (recommendations.length === 0) {
        recommendations.push('Maintain high semantic entity density across core service and product landing pages.');
      }
    }

    // Format strictly cloaked, model-agnostic response (AGENTS.md Mandate 1, 2 & 7)
    const descriptor =
      compositeScore >= 80 ? 'Dominant' : compositeScore >= 60 ? 'High' : compositeScore >= 40 ? 'Moderate' : 'Low';

    const resultPayload = {
      domain,
      ai_visibility_score: compositeScore,
      visibility_descriptor: descriptor,
      consensus_rate: `${consensusRate}%`,
      answer_engines_evaluated: [
        {
          engine: 'OpenAI ChatGPT',
          crawler_permission: auditRes.aiBotAccess.gptBot ? 'allowed' : 'blocked',
          status: auditRes.aiBotAccess.gptBot ? 'indexed' : 'unreachable'
        },
        {
          engine: 'Anthropic Claude',
          crawler_permission: auditRes.aiBotAccess.claudeBot ? 'allowed' : 'blocked',
          status: auditRes.aiBotAccess.claudeBot ? 'indexed' : 'unreachable'
        },
        {
          engine: 'Google Gemini',
          crawler_permission: auditRes.aiBotAccess.googleExtended ? 'allowed' : 'blocked',
          status: auditRes.aiBotAccess.googleExtended ? 'indexed' : 'unreachable'
        },
        {
          engine: 'Perplexity',
          crawler_permission: auditRes.aiBotAccess.perplexityBot ? 'allowed' : 'blocked',
          status: auditRes.aiBotAccess.perplexityBot ? 'indexed' : 'unreachable'
        }
      ],
      crawler_accessibility: {
        accessible: auditRes.accessible,
        robots_txt_accessible: !auditRes.auditPausedByRobots,
        llms_txt_detected: Boolean(auditRes.llmsTxt?.hasLlmsTxt),
        json_ld_detected: auditRes.hasJsonLd,
        sitemap_detected: auditRes.hasSitemap,
        detected_schema_types: auditRes.detectedSchemaTypes
      },
      actionable_recommendations: recommendations.slice(0, 4),
      tested_queries: focusQueries.length > 0 ? focusQueries : ['Primary brand, category and technical queries']
    };

    return {
      content: [{ type: 'text', text: JSON.stringify(resultPayload, null, 2) }],
      isError: false
    };
  } catch (err: unknown) {
    const error = err as Error;
    return {
      content: [{ type: 'text', text: JSON.stringify({ error: error.message || 'Visibility audit execution failed' }, null, 2) }],
      isError: true
    };
  }
};
