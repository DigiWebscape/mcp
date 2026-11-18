/**
 * DigiWebscape MCP Tools Registry
 * Exports all canonical tool definitions and executable handlers.
 */

import type { McpToolDefinition, McpToolHandler } from '../types.js';
import { auditVisibilityDefinition, auditVisibilityHandler } from './audit-visibility.js';
import { telemetrySummaryDefinition, telemetrySummaryHandler } from './telemetry-summary.js';
import { campaignAnalyticsDefinition, campaignAnalyticsHandler } from './campaign-analytics.js';
import { compareCompetitorsDefinition, compareCompetitorsHandler } from './compare-competitors.js';
import { verifySchemaGraphDefinition, verifySchemaGraphHandler } from './verify-schema-graph.js';
import { analyzeContentAeoDefinition, analyzeContentAeoHandler } from './analyze-content-aeo.js';
import { atpProductQueryDefinition, atpProductQueryHandler } from './atp-product-query.js';

export interface RegisteredTool {
  definition: McpToolDefinition;
  handler: McpToolHandler;
}

export const CANONICAL_MCP_TOOLS: RegisteredTool[] = [
  { definition: auditVisibilityDefinition, handler: auditVisibilityHandler },
  { definition: telemetrySummaryDefinition, handler: telemetrySummaryHandler },
  { definition: campaignAnalyticsDefinition, handler: campaignAnalyticsHandler },
  { definition: compareCompetitorsDefinition, handler: compareCompetitorsHandler },
  { definition: verifySchemaGraphDefinition, handler: verifySchemaGraphHandler },
  { definition: analyzeContentAeoDefinition, handler: analyzeContentAeoHandler },
  { definition: atpProductQueryDefinition, handler: atpProductQueryHandler }
];

export {
  auditVisibilityDefinition,
  auditVisibilityHandler,
  telemetrySummaryDefinition,
  telemetrySummaryHandler,
  campaignAnalyticsDefinition,
  campaignAnalyticsHandler,
  compareCompetitorsDefinition,
  compareCompetitorsHandler,
  verifySchemaGraphDefinition,
  verifySchemaGraphHandler,
  analyzeContentAeoDefinition,
  analyzeContentAeoHandler,
  atpProductQueryDefinition,
  atpProductQueryHandler
};
