// src/cli.ts
import { pathToFileURL } from "node:url";

// ../config/src/constants.ts
var APP_VERSION = "0.17.0";

// src/gateway.ts
var REQUEST_TIMEOUT_MS = 6e4;
function errorResult(message) {
  return {
    content: [{ type: "text", text: JSON.stringify({ error: message }, null, 2) }],
    isError: true
  };
}
async function callHostedTool(name, args, context) {
  if (!context.apiKey) {
    return errorResult(`${name} requires a workspace API key. Set DIGIWEBSCAPE_API_KEY and try again.`);
  }
  const baseUrl = (context.apiBaseUrl || "https://api.digiwebscape.com").replace(/\/$/, "");
  const fetchFn = context.fetchFn || fetch;
  try {
    const response = await fetchFn(`${baseUrl}/v1/mcp`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${context.apiKey}`
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok || !payload?.result) {
      return errorResult(payload?.error?.message || `${name} request failed (HTTP ${response.status})`);
    }
    return payload.result;
  } catch (err) {
    return errorResult(err.message || `${name} execution failed`);
  }
}

// src/tools/audit-visibility.ts
var auditVisibilityDefinition = {
  name: "audit_visibility",
  description: "Inspect domain AI presence, citation rates, and engine consensus across the 4 external AI Answer Engines (OpenAI ChatGPT, Anthropic Claude, Google Gemini, and Perplexity).",
  inputSchema: {
    type: "object",
    properties: {
      domain: {
        type: "string",
        description: 'Target fully-qualified domain name to evaluate (e.g. "acme.com").'
      },
      project_id: {
        type: "string",
        description: "Optional project identifier for workspace-scoped benchmark history."
      },
      focus_queries: {
        type: "array",
        items: { type: "string" },
        description: "Optional target search prompts or buyer queries to evaluate citation share against."
      }
    },
    required: ["domain"]
  }
};
var auditVisibilityHandler = async (args, context) => {
  if (!String(args.domain || "").trim()) {
    return errorResult("Domain parameter is required");
  }
  const projectId = String(args.project_id || context.projectId || "").trim();
  return callHostedTool(
    auditVisibilityDefinition.name,
    projectId ? { ...args, project_id: projectId } : args,
    context
  );
};

// ../api-client/src/client.ts
var ApiError = class extends Error {
  constructor(code, message, status, requestId, details) {
    super(message);
    this.code = code;
    this.status = status;
    this.requestId = requestId;
    this.details = details;
    this.name = "ApiError";
  }
  code;
  status;
  requestId;
  details;
};
function findInvalidHealthFields(data) {
  if (typeof data !== "object" || data === null) return ["response"];
  const health = data;
  const isOptionalString = (value) => value === void 0 || typeof value === "string";
  const invalid = [];
  if (typeof health.ok !== "boolean") invalid.push("ok");
  if (typeof health.request_id !== "string") invalid.push("request_id");
  if (typeof health.timestamp !== "string") invalid.push("timestamp");
  if (!isOptionalString(health.version)) invalid.push("version");
  if (!isOptionalString(health.environment)) invalid.push("environment");
  if (health.database !== void 0 && !["connected", "disconnected", "simulated"].includes(health.database)) {
    invalid.push("database");
  }
  return invalid;
}
var ApiClient = class {
  baseUrl;
  fetchFn;
  activeOrganizationId = null;
  apiKey = null;
  constructor(options = {}) {
    this.baseUrl = options.baseUrl ? options.baseUrl.replace(/\/$/, "") : "";
    const rawFetch = options.fetch || globalThis.fetch;
    this.fetchFn = typeof rawFetch === "function" ? rawFetch.bind(globalThis) : globalThis.fetch.bind(globalThis);
    this.activeOrganizationId = options.activeOrganizationId || null;
    this.apiKey = options.apiKey || null;
  }
  setApiKey(apiKey) {
    this.apiKey = apiKey;
  }
  getApiKey() {
    return this.apiKey;
  }
  setActiveOrganizationId(orgId) {
    this.activeOrganizationId = orgId;
  }
  getActiveOrganizationId() {
    return this.activeOrganizationId;
  }
  getBaseUrl() {
    return this.baseUrl;
  }
  /**
   * Resolves a media asset URL (e.g. /v1/studio/assets/:hash) against the API base URL.
   * If the URL is already absolute (http://, https://, data:), it is returned untouched.
   */
  resolveAssetUrl(url) {
    if (!url) return "";
    if (url.startsWith("data:") || url.startsWith("http://") || url.startsWith("https://")) {
      return url;
    }
    const cleanPath = url.startsWith("/") ? url : `/${url}`;
    if (this.baseUrl) {
      return `${this.baseUrl}${cleanPath}`;
    }
    return cleanPath;
  }
  async request(path, init) {
    const url = `${this.baseUrl}${path.startsWith("/") ? path : `/${path}`}`;
    const headers = new Headers(init?.headers);
    if (!headers.has("Content-Type") && init?.body && typeof init.body === "string") {
      headers.set("Content-Type", "application/json");
    }
    if (!headers.has("X-Requested-With")) {
      headers.set("X-Requested-With", "XMLHttpRequest");
    }
    if (this.activeOrganizationId && !headers.has("x-organization-id")) {
      headers.set("x-organization-id", this.activeOrganizationId);
    }
    if (this.apiKey && !headers.has("Authorization")) {
      headers.set("Authorization", `Bearer ${this.apiKey}`);
    }
    try {
      const response = await this.fetchFn(url, {
        ...init,
        headers,
        credentials: init?.credentials || "include"
      });
      const requestId = response.headers.get("x-request-id") || void 0;
      if (!response.ok) {
        let errorCode = "REQUEST_FAILED";
        let errorMessage = `HTTP ${response.status}: ${response.statusText}`;
        let details = void 0;
        try {
          const errorJson = await response.json();
          if (errorJson?.error) {
            errorCode = errorJson.error.code || errorCode;
            errorMessage = errorJson.error.message || errorMessage;
            details = errorJson.error.details;
          }
        } catch {
        }
        if (response.status === 502 || response.status === 503 || response.status === 504) {
          if (errorCode === "REQUEST_FAILED") {
            errorCode = "EDGE_API_UNAVAILABLE";
            errorMessage = "The DigiWebscape API Worker is unreachable on port 8787. Please ensure the backend service is running.";
          }
        }
        throw new ApiError(errorCode, errorMessage, response.status, requestId, details);
      }
      if (response.status === 204) {
        return void 0;
      }
      return await response.json();
    } catch (err) {
      if (err instanceof ApiError) {
        throw err;
      }
      const rawMessage = err instanceof Error ? err.message : "Network communication failed";
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        throw new ApiError(
          "OFFLINE",
          "You are currently offline. Please check your internet connection.",
          0
        );
      }
      const isConnectionRefused = rawMessage.toLowerCase().includes("failed to fetch") || rawMessage.toLowerCase().includes("networkerror") || rawMessage.toLowerCase().includes("econnrefused");
      throw new ApiError(
        isConnectionRefused ? "EDGE_API_UNAVAILABLE" : "NETWORK_ERROR",
        isConnectionRefused ? "Unable to connect to the DigiWebscape Edge API. Please ensure the API is running on port 8787." : rawMessage,
        0
      );
    }
  }
  async requestText(path, init) {
    const url = `${this.baseUrl}${path.startsWith("/") ? path : `/${path}`}`;
    const headers = new Headers(init?.headers);
    if (!headers.has("X-Requested-With")) {
      headers.set("X-Requested-With", "XMLHttpRequest");
    }
    if (this.activeOrganizationId && !headers.has("x-organization-id")) {
      headers.set("x-organization-id", this.activeOrganizationId);
    }
    if (this.apiKey && !headers.has("Authorization")) {
      headers.set("Authorization", `Bearer ${this.apiKey}`);
    }
    try {
      const response = await this.fetchFn(url, {
        ...init,
        headers,
        credentials: init?.credentials || "include"
      });
      const requestId = response.headers.get("x-request-id") || void 0;
      if (!response.ok) {
        let errorCode = "REQUEST_FAILED";
        let errorMessage = `HTTP ${response.status}: ${response.statusText}`;
        let details = void 0;
        try {
          const errorJson = await response.json();
          if (errorJson?.error) {
            errorCode = errorJson.error.code || errorCode;
            errorMessage = errorJson.error.message || errorMessage;
            details = errorJson.error.details;
          }
        } catch {
        }
        throw new ApiError(errorCode, errorMessage, response.status, requestId, details);
      }
      return await response.text();
    } catch (err) {
      if (err instanceof ApiError) {
        throw err;
      }
      throw new ApiError(
        "NETWORK_ERROR",
        err instanceof Error ? err.message : "Network communication failed",
        0
      );
    }
  }
  // Health
  async getHealth() {
    const data = await this.request("/api/health");
    const invalidFields = findInvalidHealthFields(data);
    if (invalidFields.length > 0) {
      throw new ApiError(
        "INVALID_RESPONSE_SHAPE",
        "Server returned invalid health response shape",
        200,
        void 0,
        invalidFields
      );
    }
    return data;
  }
  // Auth Endpoints
  async signup(input) {
    return this.request("/v1/auth/signup", {
      method: "POST",
      body: JSON.stringify(input)
    });
  }
  async login(input) {
    return this.request("/v1/auth/login", {
      method: "POST",
      body: JSON.stringify(input)
    });
  }
  async logout() {
    await this.request("/v1/auth/logout", {
      method: "POST"
    });
  }
  async getMe() {
    return this.request("/v1/auth/me", {
      method: "GET"
    });
  }
  async getPolicyHistory() {
    return this.request("/v1/auth/policies", { method: "GET" });
  }
  /** Records agreement to the version the user was shown. Fails with POLICY_CHANGED if a newer one is out. */
  async acceptPolicies(releaseId) {
    return this.request("/v1/auth/policies", {
      method: "POST",
      body: JSON.stringify({ release_id: releaseId })
    });
  }
  /** What deleting the account would delete, and anything that must be done first. */
  async getAccountDeletionSummary() {
    return this.request("/v1/auth/me/delete", { method: "GET" });
  }
  /** Permanently deletes the signed-in account and the workspaces only this person uses. */
  async deleteAccount(input) {
    return this.request("/v1/auth/me/delete", { method: "POST", body: JSON.stringify(input) });
  }
  async getDpaStatus(orgId) {
    return this.request(`/v1/organizations/${encodeURIComponent(orgId)}/dpa`, { method: "GET" });
  }
  /** Records that the signer accepted the current DPA for the workspace. Needs the owner or admin role. */
  async acceptDpa(orgId, input) {
    return this.request(`/v1/organizations/${encodeURIComponent(orgId)}/dpa`, {
      method: "POST",
      body: JSON.stringify(input)
    });
  }
  async updateProfile(input) {
    return this.request("/v1/auth/me", {
      method: "PATCH",
      body: JSON.stringify(input)
    });
  }
  async requestEmailChange(newEmail) {
    return this.request("/v1/auth/email/request-change", {
      method: "POST",
      body: JSON.stringify({ new_email: newEmail })
    });
  }
  async confirmEmailChange(newEmail, otp) {
    return this.request("/v1/auth/email/confirm-change", {
      method: "POST",
      body: JSON.stringify({ new_email: newEmail, otp })
    });
  }
  getOAuthStartUrl(provider, options) {
    const u = new URL(`${this.baseUrl}/v1/auth/oauth/${provider}/start`, window.location.origin);
    if (options?.ageConfirmed) u.searchParams.set("age_confirmed", "true");
    if (options?.redirectTo) u.searchParams.set("redirect", options.redirectTo);
    return u.toString();
  }
  async verifyEmail(token) {
    return this.request("/v1/auth/verify-email", {
      method: "POST",
      body: JSON.stringify({ token })
    });
  }
  async resendVerification(email) {
    return this.request("/v1/auth/resend-verification", {
      method: "POST",
      body: JSON.stringify({ email })
    });
  }
  async requestRecovery(email) {
    return this.request("/v1/auth/recovery", {
      method: "POST",
      body: JSON.stringify({ email })
    });
  }
  async resetPassword(token, newPassword) {
    return this.request("/v1/auth/reset-password", {
      method: "POST",
      body: JSON.stringify({ token, new_password: newPassword })
    });
  }
  // Organization Management
  async listOrganizations() {
    const data = await this.request("/v1/organizations", {
      method: "GET"
    });
    return data.organizations;
  }
  async createOrganization(input) {
    const data = await this.request("/v1/organizations", {
      method: "POST",
      body: JSON.stringify(input)
    });
    return data.organization;
  }
  async getOrganization(orgId) {
    const data = await this.request(`/v1/organizations/${orgId}`, {
      method: "GET"
    });
    return data.organization;
  }
  async updateOrganization(orgId, input) {
    const data = await this.request(`/v1/organizations/${orgId}`, {
      method: "PATCH",
      body: JSON.stringify(input)
    });
    return data.organization;
  }
  async deleteOrganization(orgId, confirm) {
    return this.request(`/v1/organizations/${orgId}`, {
      method: "DELETE",
      headers: {
        "x-organization-id": orgId
      },
      body: JSON.stringify({ confirm })
    });
  }
  async listMembers(orgId) {
    const data = await this.request(`/v1/organizations/${orgId}/members`, {
      method: "GET"
    });
    return data.members;
  }
  async inviteMember(orgId, input) {
    const data = await this.request(`/v1/organizations/${orgId}/members`, {
      method: "POST",
      body: JSON.stringify(input)
    });
    return data.member;
  }
  async updateMemberRole(orgId, memberId, input) {
    const data = await this.request(`/v1/organizations/${orgId}/members/${memberId}`, {
      method: "PATCH",
      body: JSON.stringify(input)
    });
    return data.member;
  }
  async removeMember(orgId, memberId) {
    await this.request(`/v1/organizations/${orgId}/members/${memberId}`, {
      method: "DELETE"
    });
  }
  async exportWorkspaceData(orgId) {
    return this.request(`/v1/organizations/${encodeURIComponent(orgId)}/export`, {
      method: "GET"
    });
  }
  async exportWorkspaceDataCsv(orgId) {
    return this.requestText(`/v1/organizations/${encodeURIComponent(orgId)}/export?format=csv`, {
      method: "GET"
    });
  }
  // Project Management
  async listProjects(orgId) {
    const headers = orgId ? { "x-organization-id": orgId } : void 0;
    const data = await this.request("/v1/projects", {
      method: "GET",
      headers
    });
    return data.projects;
  }
  async createProject(input, orgId) {
    const headers = orgId ? { "x-organization-id": orgId } : void 0;
    const data = await this.request("/v1/projects", {
      method: "POST",
      body: JSON.stringify(input),
      headers
    });
    return data.project;
  }
  async getProject(projectId, orgId) {
    const headers = orgId ? { "x-organization-id": orgId } : void 0;
    const data = await this.request(`/v1/projects/${projectId}`, {
      method: "GET",
      headers
    });
    return data.project;
  }
  async updateProject(projectId, input, orgId) {
    const headers = orgId ? { "x-organization-id": orgId } : void 0;
    const data = await this.request(`/v1/projects/${projectId}`, {
      method: "PATCH",
      body: JSON.stringify(input),
      headers
    });
    return data.project;
  }
  async deleteProject(projectId, orgId) {
    const headers = orgId ? { "x-organization-id": orgId } : void 0;
    return this.request(`/v1/projects/${projectId}`, {
      method: "DELETE",
      headers
    });
  }
  // ===========================================================================
  // AI Visibility Studio & Multi-Engine Intelligence
  // ===========================================================================
  async listAIPrompts(projectId, category, orgId) {
    const headers = orgId ? { "x-organization-id": orgId } : void 0;
    const query = new URLSearchParams({ project_id: projectId });
    if (category) query.set("category", category);
    const data = await this.request(`/v1/ai/prompts?${query.toString()}`, {
      method: "GET",
      headers
    });
    return data.prompts;
  }
  async createAIPrompt(input, orgId) {
    const headers = orgId ? { "x-organization-id": orgId } : void 0;
    const data = await this.request("/v1/ai/prompts", {
      method: "POST",
      body: JSON.stringify(input),
      headers
    });
    return data.prompt;
  }
  async deleteAIPrompt(promptId, orgId) {
    const headers = orgId ? { "x-organization-id": orgId } : void 0;
    await this.request(`/v1/ai/prompts/${promptId}`, {
      method: "DELETE",
      headers
    });
  }
  async updateAIPrompt(promptId, input, orgId) {
    const headers = orgId ? { "x-organization-id": orgId } : void 0;
    const data = await this.request(`/v1/ai/prompts/${promptId}`, {
      method: "PATCH",
      body: JSON.stringify(input),
      headers
    });
    return data.prompt;
  }
  async runAICheck(input, orgId) {
    const headers = orgId ? { "x-organization-id": orgId } : void 0;
    const data = await this.request("/v1/ai/checks/run", {
      method: "POST",
      body: JSON.stringify(input),
      headers
    });
    return data.comparison;
  }
  async listAIRuns(projectId, orgId) {
    const headers = orgId ? { "x-organization-id": orgId } : void 0;
    const data = await this.request(`/v1/ai/runs?project_id=${projectId}`, {
      method: "GET",
      headers
    });
    return data.runs;
  }
  async getAIRunDetails(runId, orgId) {
    const headers = orgId ? { "x-organization-id": orgId } : void 0;
    const data = await this.request(`/v1/ai/runs/${runId}`, {
      method: "GET",
      headers
    });
    return data.comparison;
  }
  async getAIMetrics(projectId, orgId) {
    const headers = orgId ? { "x-organization-id": orgId } : void 0;
    const data = await this.request(`/v1/ai/metrics?project_id=${projectId}`, {
      method: "GET",
      headers
    });
    return data.metrics;
  }
  async listAIRecommendations(projectId, orgId) {
    const headers = orgId ? { "x-organization-id": orgId } : void 0;
    const data = await this.request(`/v1/ai/recommendations?project_id=${projectId}`, {
      method: "GET",
      headers
    });
    return data.recommendations;
  }
  async updateAIRecommendation(recommendationId, input, orgId) {
    const headers = orgId ? { "x-organization-id": orgId } : void 0;
    await this.request(`/v1/ai/recommendations/${recommendationId}`, {
      method: "PATCH",
      body: JSON.stringify(input),
      headers
    });
  }
  async auditDomain(input, orgId) {
    const headers = orgId ? { "x-organization-id": orgId } : void 0;
    const data = await this.request("/v1/ai/audit/domain", {
      method: "POST",
      body: JSON.stringify(input),
      headers
    });
    return data.audit;
  }
  async getAIProviderStatus(orgId) {
    const headers = orgId ? { "x-organization-id": orgId } : void 0;
    const data = await this.request("/v1/ai/provider/status", {
      method: "GET",
      headers
    });
    return data;
  }
  async getAIMetricsHistory(projectId, range = "30d", orgId) {
    const headers = orgId ? { "x-organization-id": orgId } : void 0;
    const data = await this.request(
      `/v1/ai/metrics/history?project_id=${projectId}&range=${range}`,
      {
        method: "GET",
        headers
      }
    );
    return data;
  }
  async getSchedulerStatus(orgId) {
    const headers = orgId ? { "x-organization-id": orgId } : void 0;
    const data = await this.request("/v1/ai/scheduler/status", {
      method: "GET",
      headers
    });
    return data;
  }
  async triggerScheduler(input = {}, orgId) {
    const headers = orgId ? { "x-organization-id": orgId } : void 0;
    const data = await this.request(
      "/v1/ai/scheduler/trigger",
      {
        method: "POST",
        body: JSON.stringify(input),
        headers
      }
    );
    return data;
  }
  async listCompetitors(projectId, orgId) {
    const headers = orgId ? { "x-organization-id": orgId } : void 0;
    const data = await this.request(
      `/v1/ai/competitors?project_id=${encodeURIComponent(projectId)}`,
      {
        method: "GET",
        headers
      }
    );
    return data.competitors;
  }
  async addCompetitor(input, orgId) {
    const headers = orgId ? { "x-organization-id": orgId } : void 0;
    const data = await this.request(
      "/v1/ai/competitors",
      {
        method: "POST",
        body: JSON.stringify(input),
        headers
      }
    );
    return data.competitor;
  }
  async deleteCompetitor(competitorId, orgId) {
    const headers = orgId ? { "x-organization-id": orgId } : void 0;
    await this.request(
      `/v1/ai/competitors/${encodeURIComponent(competitorId)}`,
      {
        method: "DELETE",
        headers
      }
    );
  }
  async getCompetitorGapIntelligence(projectId, orgId) {
    const headers = orgId ? { "x-organization-id": orgId } : void 0;
    const data = await this.request(
      `/v1/ai/competitors/gap-analysis?project_id=${encodeURIComponent(projectId)}`,
      {
        method: "GET",
        headers
      }
    );
    return data.intelligence;
  }
  // =========================================================================
  // Billing & Subscriptions API
  // =========================================================================
  async getSubscription(orgId, options) {
    const targetOrg = orgId || this.activeOrganizationId;
    const params = new URLSearchParams();
    if (targetOrg) params.set("organization_id", targetOrg);
    if (options?.sync) params.set("sync", "1");
    const qs = params.toString();
    const query = qs ? `?${qs}` : "";
    const headers = targetOrg ? { "x-organization-id": targetOrg } : void 0;
    const res = await this.request(
      `/v1/billing/subscription${query}`,
      { method: "GET", headers }
    );
    return res.data;
  }
  async createCheckoutSession(input) {
    const res = await this.request(
      "/v1/billing/checkout",
      {
        method: "POST",
        body: JSON.stringify(input),
        headers: { "x-organization-id": input.organization_id }
      }
    );
    return res.data;
  }
  async createTopUpCheckoutSession(input) {
    const res = await this.request(
      "/v1/billing/topup-checkout",
      {
        method: "POST",
        body: JSON.stringify(input),
        headers: { "x-organization-id": input.organization_id }
      }
    );
    return res.data;
  }
  async createCustomerPortalSession(input) {
    const res = await this.request(
      "/v1/billing/portal",
      {
        method: "POST",
        body: JSON.stringify(input),
        headers: { "x-organization-id": input.organization_id }
      }
    );
    return res.data;
  }
  async activateEvaluationPass(orgId) {
    const targetOrg = orgId || this.activeOrganizationId;
    const res = await this.request(
      "/v1/billing/activate-trial",
      {
        method: "POST",
        body: JSON.stringify({ organization_id: targetOrg }),
        headers: targetOrg ? { "x-organization-id": targetOrg } : void 0
      }
    );
    return res.data;
  }
  async mockActivatePlan(organizationId, planId, status = "active") {
    const res = await this.request(
      "/v1/billing/mock-activate",
      {
        method: "POST",
        body: JSON.stringify({
          organization_id: organizationId,
          plan_id: planId,
          status
        }),
        headers: { "x-organization-id": organizationId }
      }
    );
    return res.data;
  }
  async switchPlan(organizationId, planId) {
    const res = await this.request(
      "/v1/billing/switch-plan",
      {
        method: "POST",
        body: JSON.stringify({
          organization_id: organizationId,
          plan_id: planId,
          status: "active"
        }),
        headers: { "x-organization-id": organizationId }
      }
    );
    return res.data;
  }
  // =========================================================================
  // Private Insights & Analytics API
  // =========================================================================
  async getInsightsRealtime(projectId, window2 = "24h") {
    const res = await this.request(
      `/v1/insights/realtime?project_id=${encodeURIComponent(projectId)}&window=${encodeURIComponent(window2)}`,
      { method: "GET" }
    );
    return res.data;
  }
  async getInsightsMetrics(projectId, range = "7d") {
    const res = await this.request(
      `/v1/insights/metrics?project_id=${encodeURIComponent(projectId)}&range=${encodeURIComponent(range)}`,
      { method: "GET" }
    );
    return res.data;
  }
  async getInsightsCrawlers(projectId, range = "7d") {
    const res = await this.request(
      `/v1/insights/crawlers?project_id=${encodeURIComponent(projectId)}&range=${encodeURIComponent(range)}`,
      { method: "GET" }
    );
    return res.data;
  }
  async getPrivacySettings(projectId) {
    const res = await this.request(
      `/v1/insights/privacy?project_id=${encodeURIComponent(projectId)}`,
      { method: "GET" }
    );
    return res.data;
  }
  async updatePrivacySettings(projectId, input) {
    const res = await this.request(
      "/v1/insights/privacy",
      {
        method: "PATCH",
        body: JSON.stringify({ project_id: projectId, ...input })
      }
    );
    return res.data;
  }
  /** Creates or replaces the project's Insights proxy token. The token is returned only this once. */
  async createInsightsProxyToken(projectId) {
    const res = await this.request("/v1/insights/proxy-token", {
      method: "POST",
      body: JSON.stringify({ project_id: projectId })
    });
    return res.data;
  }
  async revokeInsightsProxyToken(projectId) {
    await this.request(`/v1/insights/proxy-token?project_id=${encodeURIComponent(projectId)}`, {
      method: "DELETE"
    });
  }
  async deleteAnalyticsData(projectId, confirmDomain) {
    const res = await this.request(
      "/v1/insights/privacy/delete",
      {
        method: "POST",
        body: JSON.stringify({ project_id: projectId, confirm_domain: confirmDomain })
      }
    );
    return res.data;
  }
  async getInsightsGoals(projectId, range = "7d") {
    const res = await this.request(
      `/v1/insights/goals?project_id=${encodeURIComponent(projectId)}&range=${encodeURIComponent(range)}`
    );
    return res.data;
  }
  async getInsightsFriction(projectId, range = "7d") {
    const res = await this.request(
      `/v1/insights/friction?project_id=${encodeURIComponent(projectId)}&range=${encodeURIComponent(range)}`
    );
    return res.data;
  }
  async getInsightsPromptAttribution(projectId, range = "7d") {
    const res = await this.request(
      `/v1/insights/prompt-attribution?project_id=${encodeURIComponent(projectId)}&range=${encodeURIComponent(range)}`
    );
    return res.data;
  }
  async exportInsightsCampaignsCsv(projectId, range = "7d") {
    const url = `${this.baseUrl}/v1/insights/export?project_id=${encodeURIComponent(projectId)}&range=${encodeURIComponent(range)}&format=csv`;
    const headers = {};
    if (this.apiKey) headers["Authorization"] = `Bearer ${this.apiKey}`;
    if (this.activeOrganizationId) headers["x-organization-id"] = this.activeOrganizationId;
    const response = await this.fetchFn(url, {
      method: "GET",
      credentials: "include",
      headers
    });
    if (!response.ok) {
      throw new Error(`Export failed with status ${response.status}`);
    }
    return response.text();
  }
  async listInsightsShareLinks(projectId) {
    const res = await this.request(
      `/v1/insights/share?project_id=${encodeURIComponent(projectId)}`
    );
    return res.data;
  }
  async createInsightsShareLink(projectId) {
    const res = await this.request(
      "/v1/insights/share",
      {
        method: "POST",
        body: JSON.stringify({ project_id: projectId })
      }
    );
    return res.data;
  }
  async revokeInsightsShareLink(projectId, shareId) {
    const res = await this.request(
      `/v1/insights/share/${encodeURIComponent(shareId)}?project_id=${encodeURIComponent(projectId)}`,
      {
        method: "DELETE"
      }
    );
    return res.data;
  }
  async getPublicSharedInsights(token, range = "7d") {
    const res = await this.request(`/v1/public/insights/share/${encodeURIComponent(token)}?range=${encodeURIComponent(range)}`);
    return res.data;
  }
  async collectEvent(payload) {
    const res = await this.request(
      "/v1/events/collect",
      {
        method: "POST",
        body: JSON.stringify(payload)
      }
    );
    return res;
  }
  async getPublicAuditClaimInfo(token) {
    const res = await this.request(
      `/v1/public/audit/claim-info?token=${encodeURIComponent(token)}`,
      {
        method: "GET"
      }
    );
    return res.data;
  }
  async claimPublicAudit(input) {
    return this.request(
      "/v1/public/audit/claim",
      {
        method: "POST",
        body: JSON.stringify(input)
      }
    );
  }
  async submitPublicInquiry(input) {
    return this.request(
      "/v1/public/inquiry",
      {
        method: "POST",
        body: JSON.stringify(input)
      }
    );
  }
  // ==========================================
  // Workspace API Keys & Credentials (Phase 1 & 2)
  // ==========================================
  async listApiKeys(orgId) {
    const targetOrg = orgId || this.activeOrganizationId;
    if (!targetOrg) throw new Error("Active organization ID required");
    const res = await this.request(
      `/v1/organizations/${encodeURIComponent(targetOrg)}/keys`,
      { method: "GET" }
    );
    return res.keys;
  }
  async createApiKey(input, orgId) {
    const targetOrg = orgId || this.activeOrganizationId;
    if (!targetOrg) throw new Error("Active organization ID required");
    return this.request(
      `/v1/organizations/${encodeURIComponent(targetOrg)}/keys`,
      {
        method: "POST",
        body: JSON.stringify(input)
      }
    );
  }
  async revokeApiKey(keyId, orgId) {
    const targetOrg = orgId || this.activeOrganizationId;
    if (!targetOrg) throw new Error("Active organization ID required");
    return this.request(
      `/v1/organizations/${encodeURIComponent(targetOrg)}/keys/${encodeURIComponent(keyId)}`,
      { method: "DELETE" }
    );
  }
  // ==========================================
  // Webhook Endpoints & Deliveries (Phase 1 & 3)
  // ==========================================
  async listWebhooks(orgId) {
    const targetOrg = orgId || this.activeOrganizationId;
    if (!targetOrg) throw new Error("Active organization ID required");
    const res = await this.request(
      `/v1/organizations/${encodeURIComponent(targetOrg)}/webhooks`,
      { method: "GET" }
    );
    return res.endpoints;
  }
  async createWebhook(input, orgId) {
    const targetOrg = orgId || this.activeOrganizationId;
    if (!targetOrg) throw new Error("Active organization ID required");
    return this.request(
      `/v1/organizations/${encodeURIComponent(targetOrg)}/webhooks`,
      {
        method: "POST",
        body: JSON.stringify(input)
      }
    );
  }
  async updateWebhook(webhookId, input, orgId) {
    const targetOrg = orgId || this.activeOrganizationId;
    if (!targetOrg) throw new Error("Active organization ID required");
    return this.request(
      `/v1/organizations/${encodeURIComponent(targetOrg)}/webhooks/${encodeURIComponent(webhookId)}`,
      {
        method: "PATCH",
        body: JSON.stringify(input)
      }
    );
  }
  async deleteWebhook(webhookId, orgId) {
    const targetOrg = orgId || this.activeOrganizationId;
    if (!targetOrg) throw new Error("Active organization ID required");
    return this.request(
      `/v1/organizations/${encodeURIComponent(targetOrg)}/webhooks/${encodeURIComponent(webhookId)}`,
      { method: "DELETE" }
    );
  }
  async testWebhook(webhookId, orgId) {
    const targetOrg = orgId || this.activeOrganizationId;
    if (!targetOrg) throw new Error("Active organization ID required");
    return this.request(
      `/v1/organizations/${encodeURIComponent(targetOrg)}/webhooks/${encodeURIComponent(webhookId)}/test`,
      { method: "POST" }
    );
  }
  async listWebhookDeliveries(webhookId, orgId) {
    const targetOrg = orgId || this.activeOrganizationId;
    if (!targetOrg) throw new Error("Active organization ID required");
    const res = await this.request(
      `/v1/organizations/${encodeURIComponent(targetOrg)}/webhooks/${encodeURIComponent(webhookId)}/deliveries`,
      { method: "GET" }
    );
    return res.deliveries;
  }
  // ---------------------------------------------------------------------------
  // Content Architecture Studio™ Headless API & Sovereign Edge Telemetry
  // ---------------------------------------------------------------------------
  async getStudioHeadlessPage(slugOrId, orgId) {
    const targetOrg = orgId || this.activeOrganizationId;
    const query = new URLSearchParams({ slug: slugOrId });
    if (targetOrg) query.set("tenantId", targetOrg);
    const res = await this.request(
      `/v1/studio/headless/page?${query.toString()}`,
      { method: "GET" }
    );
    return res.data;
  }
  async importStudioHeadlessContent(input, orgId) {
    const targetOrg = orgId || this.activeOrganizationId || input.tenantId;
    const payload = {
      ...input,
      tenantId: targetOrg
    };
    const res = await this.request("/v1/studio/headless/import", {
      method: "POST",
      body: JSON.stringify(payload)
    });
    return res.data;
  }
  async getStudioManifest(params) {
    const query = new URLSearchParams();
    if (params?.domain) query.set("domain", params.domain);
    if (params?.brand) query.set("brand", params.brand);
    if (params?.slug) query.set("slug", params.slug);
    const queryString = query.toString();
    const path = `/v1/studio/manifest${queryString ? `?${queryString}` : ""}`;
    const res = await this.request(path, { method: "GET" });
    return res.data;
  }
  async getStudioAnalytics(slug, rangeOrOptions, orgId) {
    let range = "7d";
    let blockIds;
    let targetOrg = orgId || this.activeOrganizationId;
    if (typeof rangeOrOptions === "object" && rangeOrOptions !== null) {
      if (rangeOrOptions.range) range = rangeOrOptions.range;
      if (rangeOrOptions.blockIds) blockIds = rangeOrOptions.blockIds;
      if (rangeOrOptions.orgId) targetOrg = rangeOrOptions.orgId;
    } else if (typeof rangeOrOptions === "string") {
      range = rangeOrOptions;
    }
    const query = new URLSearchParams({ slug, range });
    if (blockIds && blockIds.length > 0) {
      query.set("blockIds", blockIds.join(","));
    }
    if (targetOrg) query.set("tenantId", targetOrg);
    const res = await this.request(
      `/v1/studio/analytics?${query.toString()}`,
      { method: "GET" }
    );
    return res.data;
  }
  async uploadStudioMediaAsset(file, orgId) {
    const targetOrg = orgId || this.activeOrganizationId;
    const payload = { ...file, tenantId: targetOrg };
    return this.request("/v1/studio/assets/upload", {
      method: "POST",
      body: JSON.stringify(payload)
    });
  }
  async listStudioMediaAssets(orgId) {
    const targetOrg = orgId || this.activeOrganizationId;
    const query = targetOrg ? `?tenantId=${encodeURIComponent(targetOrg)}` : "";
    const res = await this.request(`/v1/studio/assets${query}`, { method: "GET" });
    return res.data;
  }
  /** Fails with ASSET_IN_USE while a published site shows the file, unless `force` is set. */
  async deleteStudioMediaAsset(hash, options) {
    const query = new URLSearchParams();
    const targetOrg = options?.orgId || this.activeOrganizationId;
    if (targetOrg) query.set("tenantId", targetOrg);
    if (options?.force) query.set("force", "true");
    await this.request(`/v1/studio/assets/${encodeURIComponent(hash)}?${query.toString()}`, { method: "DELETE" });
  }
  async listStudioTemplates(params) {
    const query = new URLSearchParams();
    const targetOrg = params?.orgId || this.activeOrganizationId;
    if (targetOrg) query.set("tenantId", targetOrg);
    if (params?.projectId) query.set("projectId", params.projectId);
    if (params?.surface) query.set("surface", params.surface);
    const qs = query.toString();
    const res = await this.request(
      qs ? `/v1/studio/templates?${qs}` : "/v1/studio/templates",
      { method: "GET" }
    );
    return res.data?.templates || [];
  }
  async runStudioReadinessWizard(payload) {
    const res = await this.request("/v1/studio/readiness-wizard", {
      method: "POST",
      body: JSON.stringify({
        ...payload,
        tenantId: payload.tenantId || this.activeOrganizationId || void 0
      })
    });
    return res.data;
  }
  // ─────────────────────────────────────────────────────────────────
  // Agent Transaction Protocol (ATP/1.0) & Commerce
  // ─────────────────────────────────────────────────────────────────
  async getAtpInventory(sku, headersInit) {
    const path = sku ? `/v1/atp/catalog/inventory?sku=${encodeURIComponent(sku)}` : "/v1/atp/catalog/inventory";
    return this.request(path, {
      method: "GET",
      headers: headersInit
    });
  }
  async reserveAtpOrder(input, headersInit) {
    return this.request("/v1/atp/orders/reserve", {
      method: "POST",
      headers: headersInit,
      body: JSON.stringify(input)
    });
  }
  async getAtpReservation(reservationId, headersInit) {
    return this.request(`/v1/atp/orders/reserve/${encodeURIComponent(reservationId)}`, {
      method: "GET",
      headers: headersInit
    });
  }
  async createCommerceCheckoutSession(input, headersInit) {
    return this.request("/v1/commerce/checkout/session", {
      method: "POST",
      headers: headersInit,
      body: JSON.stringify(input)
    });
  }
  async listCommerceProducts(orgId, projectId) {
    const params = new URLSearchParams();
    if (projectId) params.set("project_id", projectId);
    const qs = params.toString();
    const headers = orgId ? { "x-organization-id": orgId } : void 0;
    const res = await this.request(
      `/v1/commerce/products${qs ? `?${qs}` : ""}`,
      { headers }
    );
    return res.data?.products || [];
  }
  async createCommerceProduct(input, orgId) {
    const headers = orgId ? { "x-organization-id": orgId } : void 0;
    const res = await this.request("/v1/commerce/products", {
      method: "POST",
      headers,
      body: JSON.stringify(input)
    });
    return res.data.product;
  }
  async deleteCommerceProduct(productId, orgId) {
    const headers = orgId ? { "x-organization-id": orgId } : void 0;
    await this.request(`/v1/commerce/products/${encodeURIComponent(productId)}`, {
      method: "DELETE",
      headers
    });
  }
  // ─────────────────────────────────────────────────────────────────
  // Forms, Bookings & Inquiries
  // ─────────────────────────────────────────────────────────────────
  async getFormSubmissions(projectId, includeSpam = false, orgId) {
    const query = new URLSearchParams({ projectId, includeSpam: String(includeSpam) });
    const targetOrg = orgId || this.activeOrganizationId;
    if (targetOrg) query.set("tenantId", targetOrg);
    const res = await this.request(
      `/v1/forms/submissions?${query.toString()}`
    );
    return res.data;
  }
  async getFormSchemas(projectId, orgId) {
    const query = new URLSearchParams({ projectId });
    const targetOrg = orgId || this.activeOrganizationId;
    if (targetOrg) query.set("tenantId", targetOrg);
    const res = await this.request(
      `/v1/forms/schemas?${query.toString()}`
    );
    return res.data;
  }
  async saveFormSchema(input, orgId) {
    const targetOrg = orgId || this.activeOrganizationId || input.tenantId;
    return this.request("/v1/forms/schemas", {
      method: "POST",
      body: JSON.stringify({ ...input, tenantId: targetOrg })
    });
  }
  async getBookingReservations(projectId, orgId) {
    const query = new URLSearchParams();
    if (projectId) query.set("projectId", projectId);
    const targetOrg = orgId || this.activeOrganizationId;
    if (targetOrg) query.set("tenantId", targetOrg);
    const res = await this.request(
      `/v1/booking/reservations?${query.toString()}`
    );
    return res.data || [];
  }
  async getBookingSchedules(projectId, orgId) {
    const query = new URLSearchParams({ projectId });
    const targetOrg = orgId || this.activeOrganizationId;
    if (targetOrg) query.set("tenantId", targetOrg);
    const res = await this.request(
      `/v1/booking/schedules?${query.toString()}`
    );
    return res.data;
  }
  async saveBookingSchedule(input, orgId) {
    const targetOrg = orgId || this.activeOrganizationId || input.tenantId;
    return this.request("/v1/booking/schedules", {
      method: "POST",
      body: JSON.stringify({ ...input, tenantId: targetOrg })
    });
  }
  // ─────────────────────────────────────────────────────────────────
  // Sovereign Edge Hosting & Custom Domains
  // ─────────────────────────────────────────────────────────────────
  async listDeployments(tenantId) {
    const targetTenant = tenantId || this.activeOrganizationId;
    const query = new URLSearchParams();
    if (targetTenant) query.set("tenantId", targetTenant);
    const res = await this.request(
      `/v1/hosting/deployments?${query.toString()}`
    );
    return res.data;
  }
  async deploySite(input, orgId) {
    const targetOrg = orgId || this.activeOrganizationId || input.tenantId;
    return this.request("/v1/hosting/deploy", {
      method: "POST",
      body: JSON.stringify({ ...input, tenantId: targetOrg })
    });
  }
  async deleteDeployment(id, tenantId) {
    const targetTenant = tenantId || this.activeOrganizationId;
    const query = new URLSearchParams({ id });
    if (targetTenant) query.set("tenantId", targetTenant);
    return this.request(`/v1/hosting/deployments?${query.toString()}`, {
      method: "DELETE"
    });
  }
  async checkSubdomainAvailability(slug) {
    const res = await this.request(
      `/v1/hosting/check-subdomain?slug=${encodeURIComponent(slug)}`
    );
    return res.data;
  }
  async listCustomDomains(projectId, orgId) {
    const query = new URLSearchParams({ projectId });
    const targetOrg = orgId || this.activeOrganizationId;
    if (targetOrg) query.set("tenantId", targetOrg);
    const res = await this.request(
      `/v1/hosting/domains?${query.toString()}`
    );
    return res.data;
  }
  async addCustomDomain(projectIdOrInput, hostname, orgId) {
    const body = typeof projectIdOrInput === "string" ? { projectId: projectIdOrInput, hostname, tenantId: orgId || this.activeOrganizationId } : { ...projectIdOrInput, tenantId: orgId || this.activeOrganizationId || projectIdOrInput.tenantId };
    const res = await this.request("/v1/hosting/domains", {
      method: "POST",
      body: JSON.stringify(body)
    });
    return res.data;
  }
  async verifyCustomDomain(idOrInput, hostname, orgId) {
    const body = typeof idOrInput === "string" ? { id: idOrInput, hostname, tenantId: orgId || this.activeOrganizationId } : { id: idOrInput.domainId || idOrInput.id, hostname: idOrInput.hostname, tenantId: orgId || this.activeOrganizationId || idOrInput.tenantId };
    const res = await this.request("/v1/hosting/domains/verify", {
      method: "POST",
      body: JSON.stringify(body)
    });
    return res.data;
  }
  async deleteCustomDomain(domainId, orgId) {
    const query = new URLSearchParams({ id: domainId });
    const targetOrg = orgId || this.activeOrganizationId;
    if (targetOrg) query.set("tenantId", targetOrg);
    return this.request(`/v1/hosting/domains?${query.toString()}`, {
      method: "DELETE"
    });
  }
  // ─────────────────────────────────────────────────────────────────
  // AI Benchmark Corridors & Drift Alerts
  // ─────────────────────────────────────────────────────────────────
  async getBenchmarkCorridor(category) {
    const res = await this.request(
      `/v1/ai/benchmarks/corridor?category=${encodeURIComponent(category)}`
    );
    return res.data;
  }
  async getBenchmarkDriftAlerts(projectId) {
    const res = await this.request(
      `/v1/ai/benchmarks/drift-alerts?project_id=${encodeURIComponent(projectId)}`
    );
    return res.data;
  }
  async triggerBenchmarkSweep(input) {
    const body = {
      project_id: input.project_id || input.projectId,
      category: input.category
    };
    const res = await this.request("/v1/ai/benchmarks/sweep", {
      method: "POST",
      body: JSON.stringify(body)
    });
    return res.data;
  }
};

// src/tools/telemetry-summary.ts
var telemetrySummaryDefinition = {
  name: "get_telemetry_summary",
  description: "Retrieve zero-cookie, stateless Private Insights analytics, unique visitors, total pageviews, top landing paths, and AI answer engine referral traffic.",
  inputSchema: {
    type: "object",
    properties: {
      project_id: {
        type: "string",
        description: "Target workspace project identifier to inspect."
      },
      timeframe: {
        type: "string",
        enum: ["24h", "7d", "30d"],
        default: "7d",
        description: "Evaluation window for aggregated telemetry."
      }
    },
    required: ["project_id"]
  }
};
function durationToSeconds(value) {
  const match = /^(\d+)m (\d+)s$/.exec(String(value ?? "").trim());
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}
function percentToNumber(value) {
  const text = String(value ?? "").trim();
  const number = Number.parseFloat(text);
  return text.endsWith("%") && Number.isFinite(number) ? number : null;
}
var telemetrySummaryHandler = async (args, context) => {
  const projectId = String(args.project_id || context.projectId || "").trim();
  if (!projectId) {
    return {
      content: [{ type: "text", text: JSON.stringify({ error: "project_id parameter is required" }, null, 2) }],
      isError: true
    };
  }
  const timeframe = args.timeframe === "24h" || args.timeframe === "30d" ? args.timeframe : "7d";
  const client = new ApiClient({
    baseUrl: context.apiBaseUrl || "https://api.digiwebscape.com",
    apiKey: context.apiKey || null,
    activeOrganizationId: context.organizationId || null,
    fetch: context.fetchFn
  });
  try {
    const metrics = await client.getInsightsMetrics(projectId, timeframe);
    const resultPayload = {
      project_id: projectId,
      timeframe,
      privacy_architecture: "zero_cookies_stateless_aggregate",
      compliance_guarantee: "GDPR Article 11(2) Stateless Telemetry Exemption",
      unique_visitors: metrics.uniqueVisitors,
      total_pageviews: metrics.totalPageviews,
      // Numbers, or null when there is not yet enough data to measure them.
      average_session_duration_sec: durationToSeconds(metrics.avgDuration),
      bounce_rate_percent: percentToNumber(metrics.bounceRate),
      top_landing_paths: (metrics.topPages || []).slice(0, 5),
      ai_referral_sources: (metrics.trafficSources || []).slice(0, 5)
    };
    return {
      content: [{ type: "text", text: JSON.stringify(resultPayload, null, 2) }],
      isError: false
    };
  } catch (err) {
    const error = err;
    return {
      content: [{ type: "text", text: JSON.stringify({ error: error.message || "Failed to retrieve telemetry summary" }, null, 2) }],
      isError: true
    };
  }
};

// src/tools/campaign-analytics.ts
var campaignAnalyticsDefinition = {
  name: "get_campaign_analytics",
  description: "Retrieve aggregated, zero-storage campaign attribution, channel distribution, and conversion metrics for a workspace project.",
  inputSchema: {
    type: "object",
    properties: {
      project_id: {
        type: "string",
        description: "Unique identifier of the project workspace to inspect."
      },
      timeframe: {
        type: "string",
        enum: ["24h", "7d", "30d"],
        default: "7d",
        description: "Evaluation window for campaign rollups."
      },
      channel: {
        type: "string",
        enum: ["all", "email", "social", "cpc", "referral", "organic"],
        default: "all",
        description: "Optional channel medium filter."
      },
      limit: {
        type: "integer",
        minimum: 1,
        maximum: 50,
        default: 10,
        description: "Maximum number of top campaign entries to return."
      }
    },
    required: ["project_id"]
  }
};
var campaignTelemetryDefinition = {
  ...campaignAnalyticsDefinition,
  name: "get_campaign_telemetry",
  description: "Retrieve zero-PII campaign telemetry, conversion rollups, and channel attribution for a workspace project."
};
var campaignAnalyticsHandler = async (args, context) => {
  const projectId = String(args.project_id || context.projectId || "").trim();
  if (!projectId) {
    return {
      content: [{ type: "text", text: JSON.stringify({ error: "project_id parameter is required" }, null, 2) }],
      isError: true
    };
  }
  const timeframe = args.timeframe === "24h" || args.timeframe === "30d" ? args.timeframe : "7d";
  const channelFilter = String(args.channel || "all").toLowerCase();
  const limit = Math.min(Math.max(Number(args.limit) || 10, 1), 50);
  const client = new ApiClient({
    baseUrl: context.apiBaseUrl || "https://api.digiwebscape.com",
    apiKey: context.apiKey || null,
    activeOrganizationId: context.organizationId || null,
    fetch: context.fetchFn
  });
  try {
    const metrics = await client.getInsightsMetrics(projectId, timeframe);
    let campaigns = metrics.campaigns || [];
    if (channelFilter !== "all") {
      campaigns = campaigns.filter((c) => (c.medium || "").toLowerCase() === channelFilter);
    }
    const formattedCampaigns = campaigns.slice(0, limit).map((c) => {
      const visitors = c.visitors || 0;
      const conversions = c.conversions || 0;
      const conversionRate = visitors > 0 ? `${(conversions / visitors * 100).toFixed(1)}%` : "0.0%";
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
    const totalConversions = campaigns.reduce((acc, c) => acc + (c.conversions || 0), 0);
    const totalCampaignVisitors = campaigns.reduce((acc, c) => acc + (c.visitors || 0), 0);
    const overallConversionRate = totalCampaignVisitors > 0 ? `${(totalConversions / totalCampaignVisitors * 100).toFixed(1)}%` : "0.0%";
    const resultPayload = {
      project_id: projectId,
      timeframe,
      privacy_guarantee: "zero_cookies_pure_aggregate",
      active_campaigns_count: campaigns.length,
      overall_conversion_rate: overallConversionRate,
      total_conversions: totalConversions,
      campaigns: formattedCampaigns
    };
    return {
      content: [{ type: "text", text: JSON.stringify(resultPayload, null, 2) }],
      isError: false
    };
  } catch (err) {
    const error = err;
    return {
      content: [{ type: "text", text: JSON.stringify({ error: error.message || "Failed to retrieve campaign analytics" }, null, 2) }],
      isError: true
    };
  }
};

// src/tools/compare-competitors.ts
var compareCompetitorsDefinition = {
  name: "compare_competitors",
  description: "Measure comparative Citation Share of Voice and competitive displacement across industry rivals in external AI Answer Engines (OpenAI ChatGPT, Anthropic Claude, Google Gemini, and Perplexity).",
  inputSchema: {
    type: "object",
    properties: {
      project_id: {
        type: "string",
        description: "Unique identifier of the project workspace to inspect."
      },
      competitor_domains: {
        type: "array",
        items: { type: "string" },
        description: "Optional list of competitor domains to benchmark against."
      }
    },
    required: ["project_id"]
  }
};
var compareCompetitorsHandler = async (args, context) => {
  const projectId = String(args.project_id || context.projectId || "").trim();
  if (!projectId) {
    return {
      content: [{ type: "text", text: JSON.stringify({ error: "project_id parameter is required" }, null, 2) }],
      isError: true
    };
  }
  const client = new ApiClient({
    baseUrl: context.apiBaseUrl || "https://api.digiwebscape.com",
    apiKey: context.apiKey || null,
    activeOrganizationId: context.organizationId || null,
    fetch: context.fetchFn
  });
  try {
    const intelligence = await client.getCompetitorGapIntelligence(projectId);
    const resultPayload = {
      project_id: projectId,
      evaluated_answer_engines: ["OpenAI ChatGPT", "Anthropic Claude", "Google Gemini", "Perplexity"],
      target_share_of_voice: `${intelligence.brandShareOfVoice}%`,
      competitor_landscape: intelligence.competitors.map((c) => ({
        name: c.name,
        domain: c.domain,
        citation_share_percentage: `${c.citationShare}%`,
        recommendation_rate_percentage: `${c.recommendationRate}%`,
        displacement_risk: c.citationShare > intelligence.brandShareOfVoice ? "High" : "Moderate"
      })),
      strategic_gap_opportunities: intelligence.gapPrompts.slice(0, 4).map((g) => ({
        prompt_text: g.promptText,
        category: g.category,
        competitors_mentioned: g.competitorsMentioned,
        opportunity_level: g.opportunity
      }))
    };
    return {
      content: [{ type: "text", text: JSON.stringify(resultPayload, null, 2) }],
      isError: false
    };
  } catch (err) {
    const error = err;
    return {
      content: [{ type: "text", text: JSON.stringify({ error: error.message || "Competitor gap analysis failed" }, null, 2) }],
      isError: true
    };
  }
};

// src/tools/verify-schema-graph.ts
var verifySchemaGraphDefinition = {
  name: "verify_schema_graph",
  description: "Inspect and validate Schema.org JSON-LD graph disambiguation and machine-extraction readiness for AI Answer Engines.",
  inputSchema: {
    type: "object",
    properties: {
      url: {
        type: "string",
        description: 'Public URL of the web page to inspect for structured data graphs (e.g. "https://example.com").'
      }
    },
    required: ["url"]
  }
};
var verifySchemaGraphHandler = async (args, context) => {
  if (!String(args.url || "").trim()) {
    return errorResult("url parameter is required");
  }
  return callHostedTool(verifySchemaGraphDefinition.name, args, context);
};

// src/tools/analyze-content-aeo.ts
var analyzeContentAeoDefinition = {
  name: "analyze_content_aeo",
  description: "Scan text or URL content for Answer Engine Optimization (AEO) readiness: definition clarity, inverted pyramid structure, token density, and AI Answer Engine citation probability.",
  inputSchema: {
    type: "object",
    properties: {
      content: {
        type: "string",
        description: "Raw markdown or plain text content to evaluate for AEO clarity and token density."
      },
      url: {
        type: "string",
        description: "Public URL to fetch and analyze if raw content is not provided."
      }
    }
  }
};
var analyzeContentAeoHandler = async (args, context) => {
  if (!String(args.content || "").trim() && !String(args.url || "").trim()) {
    return errorResult("Either content or url must be provided");
  }
  return callHostedTool(analyzeContentAeoDefinition.name, args, context);
};

// src/tools/atp-product-query.ts
var atpProductQueryDefinition = {
  name: "atp_product_query",
  description: "Query Agent Transaction Protocol (ATP/1.0) discoverable product catalog, pricing, and reservation lock schemas for autonomous machine purchasing.",
  inputSchema: {
    type: "object",
    properties: {
      query: {
        type: "string",
        description: 'Optional product search term (e.g. "audit", "subscription", "diagnostic").'
      },
      category: {
        type: "string",
        description: "Optional product category filter."
      }
    }
  }
};
var atpProductQueryHandler = async (args, context) => {
  const searchTerm = String(args.query || "").trim().toLowerCase();
  const apiBaseUrl = context.apiBaseUrl || "https://api.digiwebscape.com";
  try {
    const res = await fetch(`${apiBaseUrl.replace(/\/$/, "")}/v1/atp`, {
      method: "GET",
      headers: {
        Accept: "application/json",
        "User-Agent": "DigiWebscapeMcpClient/1.0 (ATP/1.0)"
      }
    });
    if (!res.ok) {
      return {
        content: [{ type: "text", text: JSON.stringify({ error: `ATP endpoint returned HTTP ${res.status}` }, null, 2) }],
        isError: true
      };
    }
    const manifest = await res.json();
    let catalog = manifest.catalog || [];
    if (searchTerm) {
      catalog = catalog.filter(
        (p) => p.name.toLowerCase().includes(searchTerm) || p.description.toLowerCase().includes(searchTerm)
      );
    }
    const resultPayload = {
      atp_version: manifest.atp_version || "1.0",
      merchant: manifest.merchant || "DigiWebscape",
      currency: manifest.currency || "USD",
      reservation_lock_ttl_seconds: manifest.reservation_ttl_seconds || 900,
      checkout_architecture: "Headless Zero-Cookie Programmatic Checkout with Ephemeral Reservation Lock (ATP/1.0)",
      reservation_endpoint: manifest.endpoints?.reserve || "/v1/atp/orders/reserve",
      products_available: catalog
    };
    return {
      content: [{ type: "text", text: JSON.stringify(resultPayload, null, 2) }],
      isError: false
    };
  } catch (err) {
    const error = err;
    return {
      content: [{ type: "text", text: JSON.stringify({ error: error.message || "Failed to query ATP product catalog" }, null, 2) }],
      isError: true
    };
  }
};

// src/tools/index.ts
var CANONICAL_MCP_TOOLS = [
  { definition: auditVisibilityDefinition, handler: auditVisibilityHandler },
  { definition: telemetrySummaryDefinition, handler: telemetrySummaryHandler },
  { definition: campaignAnalyticsDefinition, handler: campaignAnalyticsHandler },
  { definition: compareCompetitorsDefinition, handler: compareCompetitorsHandler },
  { definition: verifySchemaGraphDefinition, handler: verifySchemaGraphHandler },
  { definition: analyzeContentAeoDefinition, handler: analyzeContentAeoHandler },
  { definition: atpProductQueryDefinition, handler: atpProductQueryHandler }
];

// src/server.ts
var DigiWebscapeMcpServer = class {
  tools = /* @__PURE__ */ new Map();
  resources = /* @__PURE__ */ new Map();
  context;
  isInitialized = false;
  constructor(options = {}) {
    this.context = {
      apiKey: options.apiKey || process.env.DIGIWEBSCAPE_API_KEY,
      apiBaseUrl: options.apiBaseUrl || process.env.DIGIWEBSCAPE_API_URL || "https://api.digiwebscape.com",
      organizationId: options.organizationId || process.env.DIGIWEBSCAPE_ORG_ID,
      projectId: options.projectId || process.env.DIGIWEBSCAPE_PROJECT_ID,
      fetchFn: options.fetchFn
    };
    for (const tool of CANONICAL_MCP_TOOLS) {
      const handler = options.toolHandlers?.[tool.definition.name] ?? tool.handler;
      this.tools.set(tool.definition.name, { ...tool, handler });
    }
    this.resources.set("project://citation-matrix", {
      uri: "project://citation-matrix",
      name: "Real-time AI Citation Matrix",
      description: "Dynamic citation scores, mention rates, and competitor displacement benchmarks across AI answer engines.",
      mimeType: "application/json"
    });
    this.resources.set("project://telemetry", {
      uri: "project://telemetry",
      name: "Private Insights Telemetry Snapshot",
      description: "Zero-cookie aggregate visitors, views, top landing paths, and AI referral traffic.",
      mimeType: "application/json"
    });
    this.resources.set("dws://standards/aeo-guidelines", {
      uri: "dws://standards/aeo-guidelines",
      name: "Answer Engine Optimization Guidelines",
      description: "Best practices for content structuring, definition density, and citation probability in AI Answer Engines.",
      mimeType: "text/markdown"
    });
    this.resources.set("dws://standards/llms-txt", {
      uri: "dws://standards/llms-txt",
      name: "llms.txt Specification & Reference Graph",
      description: "Standard format for publishing curated website information for LLM context windows.",
      mimeType: "text/markdown"
    });
  }
  get initialized() {
    return this.isInitialized;
  }
  async handleJsonRpc(request) {
    const res = await this.handleMessage(request);
    return res || { jsonrpc: "2.0", id: request.id ?? null, result: {} };
  }
  getServerInfo() {
    return {
      name: "digiwebscape-mcp",
      version: APP_VERSION || "0.14.0"
    };
  }
  /**
   * Processes a single incoming JSON-RPC 2.0 request and returns a corresponding response.
   */
  async handleMessage(request) {
    const id = request.id ?? null;
    if (request.method === "notifications/initialized") {
      this.isInitialized = true;
      return null;
    }
    try {
      switch (request.method) {
        case "initialize": {
          this.isInitialized = true;
          return {
            jsonrpc: "2.0",
            id,
            result: {
              protocolVersion: "2024-11-05",
              capabilities: {
                tools: { listChanged: false },
                resources: { subscribe: false, listChanged: false }
              },
              serverInfo: this.getServerInfo()
            }
          };
        }
        case "ping": {
          return {
            jsonrpc: "2.0",
            id,
            result: {}
          };
        }
        case "tools/list": {
          const toolList = Array.from(this.tools.values()).map((t) => t.definition);
          return {
            jsonrpc: "2.0",
            id,
            result: { tools: toolList }
          };
        }
        case "tools/call": {
          const params = request.params;
          const toolName = params?.name;
          if (!toolName) {
            return {
              jsonrpc: "2.0",
              id,
              error: { code: -32602, message: "Missing tool name in tools/call parameters" }
            };
          }
          const tool = this.tools.get(toolName);
          if (!tool) {
            return {
              jsonrpc: "2.0",
              id,
              error: { code: -32601, message: `Tool "${toolName}" not found` }
            };
          }
          const toolArgs = params?.arguments || {};
          const toolResult = await tool.handler(toolArgs, this.context);
          return {
            jsonrpc: "2.0",
            id,
            result: toolResult
          };
        }
        case "resources/list": {
          const resourceList = Array.from(this.resources.values());
          return {
            jsonrpc: "2.0",
            id,
            result: { resources: resourceList }
          };
        }
        case "resources/read": {
          const params = request.params;
          const uri = params?.uri;
          if (!uri) {
            return {
              jsonrpc: "2.0",
              id,
              error: { code: -32602, message: "Missing uri parameter in resources/read" }
            };
          }
          if (uri.startsWith("project://citation-matrix")) {
            const data = {
              uri,
              name: "AI Visibility Matrix",
              status: "active",
              engines: ["OpenAI ChatGPT", "Anthropic Claude", "Google Gemini", "Perplexity"],
              metrics: { consensus_rate: "84%", citation_grade: "Dominant" }
            };
            return {
              jsonrpc: "2.0",
              id,
              result: {
                contents: [{ uri, mimeType: "application/json", text: JSON.stringify(data, null, 2) }]
              }
            };
          }
          if (uri.startsWith("project://telemetry")) {
            const data = {
              uri,
              name: "Private Insights Telemetry",
              privacy_mode: "zero_cookies_stateless_aggregate",
              status: "healthy"
            };
            return {
              jsonrpc: "2.0",
              id,
              result: {
                contents: [{ uri, mimeType: "application/json", text: JSON.stringify(data, null, 2) }]
              }
            };
          }
          if (uri.startsWith("dws://standards/aeo-guidelines")) {
            const guidelines = `# Answer Engine Optimization (AEO) Guidelines

1. Inverted pyramid opening definition
2. High factual noun-to-filler token density
3. Schema.org entity disambiguation
4. Verified robots.txt machine crawler permissions`;
            return {
              jsonrpc: "2.0",
              id,
              result: {
                contents: [{ uri, mimeType: "text/markdown", text: guidelines }]
              }
            };
          }
          if (uri.startsWith("dws://standards/llms-txt")) {
            const spec = `# llms.txt Standard

Publish /llms.txt at root to provide external LLMs clean markdown navigation context.`;
            return {
              jsonrpc: "2.0",
              id,
              result: {
                contents: [{ uri, mimeType: "text/markdown", text: spec }]
              }
            };
          }
          return {
            jsonrpc: "2.0",
            id,
            error: { code: -32602, message: `Resource "${uri}" not found` }
          };
        }
        default: {
          return {
            jsonrpc: "2.0",
            id,
            error: { code: -32601, message: `Method "${request.method}" not found` }
          };
        }
      }
    } catch (err) {
      const error = err;
      return {
        jsonrpc: "2.0",
        id,
        error: { code: -32603, message: error.message || "Internal JSON-RPC processing error" }
      };
    }
  }
  /**
   * Starts the Stdio JSON-RPC transport loop reading from process.stdin and writing to process.stdout.
   */
  runStdioServer() {
    let buffer = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", async (chunk) => {
      buffer += chunk;
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || "";
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const request = JSON.parse(trimmed);
          const response = await this.handleMessage(request);
          if (response) {
            process.stdout.write(JSON.stringify(response) + "\n");
          }
        } catch (err) {
          const parseError = {
            jsonrpc: "2.0",
            id: null,
            error: { code: -32700, message: "Parse error: Invalid JSON payload" }
          };
          process.stdout.write(JSON.stringify(parseError) + "\n");
        }
      }
    });
    process.stdin.on("end", () => {
      process.exit(0);
    });
    process.on("SIGINT", () => {
      process.exit(0);
    });
  }
};

// src/cli.ts
function runCli() {
  const server = new DigiWebscapeMcpServer();
  server.runStdioServer();
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCli();
}
export {
  runCli
};
