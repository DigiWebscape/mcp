# @digiwebscape/mcp

[![npm version](https://img.shields.io/npm/v/@digiwebscape/mcp.svg)](https://www.npmjs.com/package/@digiwebscape/mcp)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)
[![MCP Spec](https://img.shields.io/badge/MCP_Spec-2024--11--05-emerald.svg)](https://modelcontextprotocol.io/)

Official Model Context Protocol (MCP) server for the [DigiWebscape Platform](https://digiwebscape.com). 

Connects **Claude Desktop**, **Cursor IDE**, **Windsurf**, and autonomous multi-agent frameworks directly to DigiWebscape for real-time AI visibility benchmarking, cookieless telemetry, structured schema validation, and autonomous agent shopping via the Agent Transaction Protocol (ATP/1.0).

---

## 🚀 Quickstart

### 1. Claude Desktop Setup
Add this to your `claude_desktop_config.json`:
* **macOS**: `~/Library/Application Support/Claude/claude_desktop_config.json`
* **Windows**: `%APPDATA%\Claude\claude_desktop_config.json`

```json
{
  "mcpServers": {
    "digiwebscape": {
      "command": "npx",
      "args": ["-y", "@digiwebscape/mcp"],
      "env": {
        "DIGIWEBSCAPE_API_KEY": "dw_mcp_live_YOUR_API_KEY",
        "DIGIWEBSCAPE_ORG_ID": "org_YOUR_ORG_ID",
        "DIGIWEBSCAPE_PROJECT_ID": "proj_YOUR_PROJECT_ID"
      }
    }
  }
}
```

### 2. Cursor IDE Setup
Add this to `.cursor/mcp.json` in your project root:

```json
{
  "mcpServers": {
    "digiwebscape": {
      "command": "npx",
      "args": ["-y", "@digiwebscape/mcp"],
      "env": {
        "DIGIWEBSCAPE_API_KEY": "dw_mcp_live_YOUR_API_KEY",
        "DIGIWEBSCAPE_ORG_ID": "org_YOUR_ORG_ID"
      }
    }
  }
}
```

### 3. Run via Stdio in Terminal
```bash
DIGIWEBSCAPE_API_KEY="dw_mcp_live_..." npx -y @digiwebscape/mcp
```

---

## 🛠️ Available MCP Tools

| Tool Name | Description | Key Parameters |
| :--- | :--- | :--- |
| **`audit_visibility`** | Inspects brand presence, citation share, and consensus across the 4 AI Answer Engines (OpenAI ChatGPT, Anthropic Claude, Google Gemini, and Perplexity). | `domain` (required), `focus_queries` |
| **`get_telemetry_summary`** | Retrieves zero-cookie, stateless Private Insights analytics, pageviews, and AI referral traffic. | `project_id` (required), `timeframe` |
| **`get_campaign_analytics`** | Retrieves zero-storage campaign attribution and conversion metrics. | `project_id` (required), `timeframe`, `channel` |
| **`compare_competitors`** | Measures Citation Share of Voice and competitive displacement across AI Answer Engines. | `project_id` (required), `competitor_domains` |
| **`verify_schema_graph`** | Inspects and validates Schema.org JSON-LD structured data for LLM entity extraction. | `url` (required) |
| **`analyze_content_aeo`** | Evaluates text or URL content for Answer Engine Optimization (AEO) token density and clarity. | `content`, `url` |
| **`atp_product_query`** | Queries Agent Transaction Protocol (ATP/1.0) catalogs and pricing for machine purchasing. | `query`, `category` |

`audit_visibility`, `verify_schema_graph` and `analyze_content_aeo` run on the hosted DigiWebscape gateway. They require `DIGIWEBSCAPE_API_KEY` with MCP access on an active paid workspace, and send the arguments you provide (including any `content`) to the gateway for analysis. Pages are read only where the site's `robots.txt` allows it, and visibility benchmarks are shown only for domains set on the selected project.

---

## 📚 Available MCP Resources

* **`project://citation-matrix`**: Real-time multi-engine citation scores and mention rates.
* **`project://telemetry`**: Aggregated visitor telemetry and top landing paths.
* **`dws://standards/aeo-guidelines`**: Canonical Answer Engine Optimization reference guidelines.
* **`dws://standards/llms-txt`**: llms.txt reference graph and context curation standards.

---

## 🔐 Environment Variables

| Variable | Description |
| :--- | :--- |
| `DIGIWEBSCAPE_API_KEY` | Your live workspace API key (`dw_mcp_live_...` or `dw_live_...`). |
| `DIGIWEBSCAPE_ORG_ID` | Workspace organization identifier (`org_...`). |
| `DIGIWEBSCAPE_PROJECT_ID` | Default project identifier (`proj_...`). |
| `DIGIWEBSCAPE_API_URL` | Canonical API base URL (defaults to `https://api.digiwebscape.com`). |

---

## 📜 License & Copyright

* **License**: MIT License ([LICENSE](./LICENSE)).
* **Programmatic Fair Use**: Governed by Section 10 of the DigiWebscape Terms of Service at [`https://digiwebscape.com/terms/#t7`](https://digiwebscape.com/terms/#t7).
* **Copyright**: Copyright © 2026 DigiWebscape. All rights reserved.
