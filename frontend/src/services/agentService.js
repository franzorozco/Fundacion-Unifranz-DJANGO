import api, { API_URL } from "./api";

export const sendMessage = async (message, sessionId = "default") => {
  const response = await api.post("/agents/chat/", { message, session_id: sessionId });
  return response.data;
};

/**
 * Streaming en tiempo real (SSE) del flujo Multi-Agente Jerárquico.
 * Emite eventos via `onEvent(eventName, data)` conforme razonan el Supervisor,
 * los Sub-Agentes ReAct, sus herramientas `@tool` y el Sintetizador.
 */
export const sendMessageStream = async (message, sessionId = null, { onEvent, signal } = {}) => {
  const token = localStorage.getItem("token");
  const response = await fetch(`${API_URL}/api/agents/chat/stream/`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "text/event-stream",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ message, session_id: sessionId }),
    signal,
  });

  if (!response.ok) {
    let errMsg = `Error HTTP ${response.status}`;
    try {
      const errJson = await response.json();
      errMsg = errJson.error || errJson.detail || errMsg;
    } catch {
      // ignorar si no es JSON
    }
    throw new Error(errMsg);
  }

  if (!response.body) {
    throw new Error("El navegador no soporta lectura por streaming.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let finalPayload = null;

  const dispatchBlock = (block) => {
    const lines = block.split("\n");
    let eventName = "message";
    const dataLines = [];

    for (const rawLine of lines) {
      const line = rawLine.trimEnd();
      if (line.startsWith("event:")) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).trim());
      }
    }

    if (dataLines.length === 0) return;
    const rawData = dataLines.join("\n");
    let parsed = rawData;
    try {
      parsed = JSON.parse(rawData);
    } catch {
      // mantener texto plano si no es JSON
    }

    if (eventName === "final") {
      finalPayload = parsed;
    } else if (eventName === "error" && parsed?.final && !finalPayload) {
      finalPayload = parsed.final;
    }

    if (onEvent) {
      onEvent(eventName, parsed);
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");

    let sepIndex = buffer.indexOf("\n\n");
    while (sepIndex !== -1) {
      const block = buffer.slice(0, sepIndex).trim();
      buffer = buffer.slice(sepIndex + 2);
      if (block) dispatchBlock(block);
      sepIndex = buffer.indexOf("\n\n");
    }
  }

  if (buffer.trim()) {
    dispatchBlock(buffer.trim());
  }

  return finalPayload;
};

// Nivel 4: Propuestas Human-in-the-Loop
export const getPendingActions = async (status = "pending") => {
  const response = await api.get(`/agents/actions/?status=${status}`);
  return response.data;
};

export const confirmAgentAction = async (proposalId) => {
  const response = await api.post(`/agents/actions/${proposalId}/confirm/`);
  return response.data;
};

export const rejectAgentAction = async (proposalId) => {
  const response = await api.post(`/agents/actions/${proposalId}/reject/`);
  return response.data;
};

// Nivel 5: Alertas Proactivas
export const getProactiveAlerts = async (includeResolved = false) => {
  const response = await api.get(`/agents/alerts/?include_resolved=${includeResolved}`);
  return response.data;
};

export const resolveProactiveAlert = async (alertId) => {
  const response = await api.post(`/agents/alerts/${alertId}/resolve/`);
  return response.data;
};

export const triggerProactiveScan = async () => {
  const response = await api.post("/agents/alerts/scan/");
  return response.data;
};

// Observabilidad y Auditoría AgentOps
export const getAgentOpsOverview = async () => {
  const response = await api.get("/agents/ops/overview/");
  return response.data;
};

export const getAgentTraces = async (params = {}) => {
  const query = new URLSearchParams();
  if (params.agent) query.append("agent", params.agent);
  if (params.success !== undefined && params.success !== "") query.append("success", params.success);
  if (params.multi_only) query.append("multi_only", "true");
  if (params.search) query.append("search", params.search);
  if (params.limit) query.append("limit", String(params.limit));
  const qs = query.toString();
  const response = await api.get(`/agents/traces/${qs ? `?${qs}` : ""}`);
  return response.data;
};

export const requestRecommendation = async (recommendationType, targetId = null) => {
  const response = await api.post("/agents/recommend/", {
    recommendation_type: recommendationType,
    target_id: targetId
  });
  return response.data;
};

export const getKnowledgeList = async () => {
  const response = await api.get("/agents/knowledge/");
  return response.data;
};

export const uploadKnowledgeFile = async (formData) => {
  const response = await api.post("/agents/knowledge/", formData, {
    headers: {
      "Content-Type": "multipart/form-data",
    },
  });
  return response.data;
};

export const uploadKnowledgeManual = async (title, content) => {
  const response = await api.post("/agents/knowledge/", { title, content });
  return response.data;
};

export const deleteKnowledgeItem = async (id) => {
  const response = await api.delete(`/agents/knowledge/${id}/`);
  return response.data;
};

export const reindexKnowledge = async () => {
  const response = await api.post("/agents/knowledge/reindex/");
  return response.data;
};

// Historial de Conversaciones
export const listConversations = async () => {
  const response = await api.get("/agents/conversations/");
  return response.data;
};

export const createConversation = async (title = "Nueva Conversación") => {
  const response = await api.post("/agents/conversations/", { title });
  return response.data;
};

export const getConversationDetail = async (id) => {
  const response = await api.get(`/agents/conversations/${id}/`);
  return response.data;
};

export const renameConversation = async (id, title) => {
  const response = await api.patch(`/agents/conversations/${id}/`, { title });
  return response.data;
};

export const deleteConversation = async (id) => {
  const response = await api.delete(`/agents/conversations/${id}/`);
  return response.data;
};

// Reportes Ejecutivos PDF con IA
export const generateExecutiveReport = async (scope = "general", focusPrompt = "") => {
  const response = await api.post("/agents/reports/executive/", {
    scope,
    focus_prompt: focusPrompt,
  });
  return response.data;
};

// Agentes especializados del módulo /campaigns
export const getCampaignsHealth = async (onlyActive = false) => {
  const response = await api.get("/agents/campaigns/health/", {
    params: { only_active: onlyActive },
  });
  return response.data;
};

export const getCampaignHealth = async (campaignId) => {
  const response = await api.get(`/agents/campaigns/${campaignId}/health/`);
  return response.data;
};

export const proposeCampaignHealthActions = async (campaignId) => {
  const response = await api.post(`/agents/campaigns/${campaignId}/health/`);
  return response.data;
};

export const generateCampaignPlan = async (campaignId, prompt = "") => {
  const response = await api.post(`/agents/campaigns/${campaignId}/plan/`, {
    mode: "generate",
    prompt,
  });
  return response.data;
};

export const proposeCampaignPlan = async (campaignId, plan) => {
  const response = await api.post(`/agents/campaigns/${campaignId}/plan/`, {
    mode: "propose",
    plan,
  });
  return response.data;
};

export const getActivityVolunteerMatches = async (activityId, limit = 8) => {
  const response = await api.get(`/agents/campaigns/activities/${activityId}/volunteers/`, {
    params: { limit },
  });
  return response.data;
};

export const proposeActivityVolunteerInvite = async (activityId, payload = {}) => {
  const response = await api.post(`/agents/campaigns/activities/${activityId}/volunteers/`, payload);
  return response.data;
};

export const getCampaignDonationsCoverage = async (limit = 10) => {
  const response = await api.get("/agents/campaigns/donations-coverage/", {
    params: { limit },
  });
  return response.data;
};

export const proposeCampaignDonationLink = async (payload = {}) => {
  const response = await api.post("/agents/campaigns/donations-coverage/", payload);
  return response.data;
};

export const getCampaignAttendanceAudit = async (campaignId = null, horizonHours = 72) => {
  const params = { horizon_hours: horizonHours };
  if (campaignId) params.campaign_id = campaignId;
  const response = await api.get("/agents/campaigns/attendance-audit/", { params });
  return response.data;
};

// --- Agentes Inteligentes del módulo /inventario-donaciones ---

export const getInventoryTriage = async (limit = 20, statusFilter = "open") => {
  const response = await api.get("/agents/inventory/triage/", {
    params: { limit, status: statusFilter },
  });
  return response.data;
};

export const getInventoryMatches = async (donationId = null, limit = 12) => {
  const params = { limit };
  if (donationId) params.donation_id = donationId;
  const response = await api.get("/agents/inventory/matches/", { params });
  return response.data;
};

export const proposeInventoryDistribution = async (payload = {}) => {
  const response = await api.post("/agents/inventory/matches/", payload);
  return response.data;
};

export const getInventoryDeliveryRoute = async ({
  city = "",
  requestIds = null,
  originLat = null,
  originLng = null,
  maxStops = 8,
} = {}) => {
  const params = { max_stops: maxStops };
  if (city) params.city = city;
  if (Array.isArray(requestIds) && requestIds.length) params.request_ids = requestIds.join(",");
  if (originLat !== null && originLat !== "") params.origin_lat = originLat;
  if (originLng !== null && originLng !== "") params.origin_lng = originLng;
  const response = await api.get("/agents/inventory/delivery-route/", { params });
  return response.data;
};

export const proposeRouteDispatch = async (payload = {}) => {
  const response = await api.post("/agents/inventory/delivery-route/", {
    ...payload,
    propose_dispatch: true,
  });
  return response.data;
};

export const getInventoryDeficits = async (stagnantDays = 7) => {
  const response = await api.get("/agents/inventory/deficits/", {
    params: { stagnant_days: stagnantDays },
  });
  return response.data;
};

export const runInventoryDeficitsScan = async () => {
  const response = await api.post("/agents/inventory/deficits/", { mode: "scan" });
  return response.data;
};

export const proposeDeficitCollectionTask = async (payload = {}) => {
  const response = await api.post("/agents/inventory/deficits/", payload);
  return response.data;
};

export const getInventoryArbitration = async (limit = 15) => {
  const response = await api.get("/agents/inventory/arbitrate/", {
    params: { limit },
  });
  return response.data;
};

export const proposeInventoryArbitration = async (payload = {}) => {
  const response = await api.post("/agents/inventory/arbitrate/", payload);
  return response.data;
};

// --- Agentes Inteligentes del módulo /coordinator/help-requests ---

export const getHelpRequestVerifiersRecommendation = async (helpRequestId, limit = 8) => {
  const response = await api.get(`/agents/help-requests/${helpRequestId}/verifiers/`, {
    params: { limit },
  });
  return response.data;
};

export const proposeVerifierAssignment = async (helpRequestId, verifierId, reason = "") => {
  const response = await api.post(`/agents/help-requests/${helpRequestId}/verifiers/`, {
    verifier_id: verifierId,
    reason,
  });
  return response.data;
};

export const getHelpRequestRisks = async (days = 30, limit = 25) => {
  const response = await api.get("/agents/help-requests/risks/", {
    params: { days, limit },
  });
  return response.data;
};

export const runHelpRequestRisksScan = async () => {
  const response = await api.post("/agents/help-requests/risks/", {});
  return response.data;
};

export const getVerificationRoute = async ({
  city = "",
  originLat = null,
  originLng = null,
  maxStops = 10,
} = {}) => {
  const params = { max_stops: maxStops };
  if (city) params.city = city;
  if (originLat !== null && originLat !== "") params.origin_lat = originLat;
  if (originLng !== null && originLng !== "") params.origin_lng = originLng;
  const response = await api.get("/agents/help-requests/verification-route/", { params });
  return response.data;
};

// --- Agentes Inteligentes del módulo /volunteer-requests ---

export const getVolunteerIntakeRanking = async (statusFilter = "open", limit = 40) => {
  const response = await api.get("/agents/volunteers/intake-ranking/", {
    params: { status: statusFilter, limit },
  });
  return response.data;
};

export const proposeApproveVolunteerApplication = async (applicationId, reason = "") => {
  const response = await api.post("/agents/volunteers/intake-ranking/", {
    application_id: applicationId,
    reason,
  });
  return response.data;
};

export const getVolunteerIntakeRisks = async (slaHours = 48) => {
  const response = await api.get("/agents/volunteers/intake-risks/", {
    params: { sla_hours: slaHours },
  });
  return response.data;
};

export const runVolunteerIntakeRisksScan = async () => {
  const response = await api.post("/agents/volunteers/intake-risks/", {});
  return response.data;
};

export const getVolunteerOnboardingMatches = async (applicationId, limit = 5) => {
  const response = await api.get(`/agents/volunteers/applications/${applicationId}/onboarding/`, {
    params: { limit },
  });
  return response.data;
};

// --- Agentes Inteligentes del módulo /solicitudes ---

export const getSolicitudesQueue = async (activityId = null) => {
  const params = {};
  if (activityId) params.activity_id = activityId;
  const response = await api.get("/agents/solicitudes/queue/", { params });
  return response.data;
};

export const proposeSolicitudesApproval = async (payload = {}) => {
  const response = await api.post("/agents/solicitudes/queue/", payload);
  return response.data;
};

export const getSolicitudesRisks = async (horizonHours = 72, staleHours = 48) => {
  const response = await api.get("/agents/solicitudes/risks/", {
    params: { horizon_hours: horizonHours, stale_hours: staleHours },
  });
  return response.data;
};

export const runSolicitudesRisksScan = async () => {
  const response = await api.post("/agents/solicitudes/risks/", {});
  return response.data;
};

// --- Agentes Inteligentes del módulo /colaboradores ---

export const getCollaboratorsRosterHealth = async () => {
  const response = await api.get("/agents/collaborators/roster-health/");
  return response.data;
};

export const scanCollaboratorsRoster = async () => {
  const response = await api.post("/agents/collaborators/roster-health/", {});
  return response.data;
};

export const getCollaboratorMatches = async (userId) => {
  const response = await api.get(`/agents/collaborators/${userId}/matches/`);
  return response.data;
};

// --- Agentes Inteligentes del módulo /coordinator ---

export const getCoordinatorBriefing = async (scope = "mine") => {
  const response = await api.get("/agents/coordinator/briefing/", { params: { scope } });
  return response.data;
};

export const scanCoordinatorBriefing = async (scope = "mine") => {
  const response = await api.post("/agents/coordinator/briefing/", { scope });
  return response.data;
};

// --- Agentes Inteligentes del módulo /tasks ---

export const getTasksHealth = async () => {
  const response = await api.get("/agents/tasks/health/");
  return response.data;
};

export const scanTasksHealth = async () => {
  const response = await api.post("/agents/tasks/health/", {});
  return response.data;
};

// --- Agentes Inteligentes del módulo /Donation-Incoming ---

export const getIncomingDonationsAudit = async (staleHours = 48) => {
  const response = await api.get("/agents/donations/incoming-audit/", {
    params: { stale_hours: staleHours },
  });
  return response.data;
};

export const scanIncomingDonationsAudit = async (staleHours = 48) => {
  const response = await api.post("/agents/donations/incoming-audit/", {
    stale_hours: staleHours,
  });
  return response.data;
};
