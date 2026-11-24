/**
 * DigiWebscape MCP Tool — analyze_content_aeo
 * Conforms to DigiWebscape Sovereign Architecture & Security Standards.
 */

import type { McpToolDefinition, McpToolHandler, McpToolResult } from '../types.js';
import { isPrivateOrReservedHost } from '@digiwebscape/validation';

export const analyzeContentAeoDefinition: McpToolDefinition = {
  name: 'analyze_content_aeo',
  description:
    'Scan text or URL content for Answer Engine Optimization (AEO) readiness: definition clarity, inverted pyramid structure, token density, and AI Answer Engine citation probability.',
  inputSchema: {
    type: 'object',
    properties: {
      content: {
        type: 'string',
        description: 'Raw markdown or plain text content to evaluate for AEO clarity and token density.'
      },
      url: {
        type: 'string',
        description: 'Public URL to fetch and analyze if raw content is not provided.'
      }
    }
  }
};

export const analyzeContentAeoHandler: McpToolHandler = async (args): Promise<McpToolResult> => {
  let text = String(args.content || '').trim();

  // If URL provided and content empty, fetch content from URL
  if (!text && args.url) {
    let targetUrl = String(args.url).trim();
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

      const res = await fetch(targetUrl, {
        headers: {
          'User-Agent': 'DigiWebscapeAudit/1.0 (+https://digiwebscape.com/bot; bot@digiwebscape.com)',
          Accept: 'text/html,text/plain'
        }
      });
      if (res.ok) {
        text = await res.text();
        // Strip HTML tags for analysis
        text = text.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
          .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
          .replace(/<[^>]+>/g, ' ')
          .replace(/\s+/g, ' ');
      }
    } catch {
      // Continue with whatever text exists
    }
  }

  if (!text) {
    return {
      content: [{ type: 'text', text: JSON.stringify({ error: 'Either content or url must be provided' }, null, 2) }],
      isError: true
    };
  }

  const wordCount = text.split(/\s+/).filter(Boolean).length;
  const sentenceCount = text.split(/[.!?]+/).filter(Boolean).length;
  const avgWordsPerSentence = sentenceCount > 0 ? Math.round(wordCount / sentenceCount) : 0;

  // Evaluate AEO criteria:
  // 1. Definition clarity check (starts with clear "is a" / "refers to" entity declaration)
  const hasEntityDefinition = /\b(is a|is an|refers to|defined as|represents)\b/i.test(text.slice(0, 500));
  // 2. Structured list check (bullet points or numbered list)
  const hasStructuredLists = /[-*•]\s+|\d+\.\s+/.test(text);
  // 3. Factual claim sentence density
  const hasFactualTokens = /\b(founded|announced|delivers|reduces|increases|supports|provides|executes)\b/i.test(text);

  let aeoReadinessScore = 50;
  if (hasEntityDefinition) aeoReadinessScore += 20;
  if (hasStructuredLists) aeoReadinessScore += 15;
  if (hasFactualTokens) aeoReadinessScore += 15;
  if (avgWordsPerSentence > 28) aeoReadinessScore -= 10; // Overly complex sentences reduce LLM extraction probability

  const recommendations: string[] = [];
  if (!hasEntityDefinition) {
    recommendations.push('Lead with a direct definition-first sentence ("X is a [category] that [key benefit]") within the first 100 words.');
  }
  if (!hasStructuredLists) {
    recommendations.push('Introduce bulleted lists or tabular data to increase LLM token extraction speed and entity grounding.');
  }
  if (avgWordsPerSentence > 25) {
    recommendations.push('Shorten sentence length to under 22 words per sentence to maximize readability and reduce ambiguity in AI syntheses.');
  }

  const resultPayload = {
    word_count: wordCount,
    sentence_count: sentenceCount,
    average_words_per_sentence: avgWordsPerSentence,
    aeo_readiness_score: Math.min(Math.max(aeoReadinessScore, 10), 98),
    definition_clarity: hasEntityDefinition ? 'Optimal' : 'Needs Optimization',
    structured_data_density: hasStructuredLists ? 'High' : 'Low',
    citation_probability: aeoReadinessScore >= 75 ? 'High' : aeoReadinessScore >= 50 ? 'Moderate' : 'Low',
    actionable_remediations: recommendations
  };

  return {
    content: [{ type: 'text', text: JSON.stringify(resultPayload, null, 2) }],
    isError: false
  };
};
