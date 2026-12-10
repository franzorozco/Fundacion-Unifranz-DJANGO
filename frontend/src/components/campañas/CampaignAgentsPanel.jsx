import React, { useEffect, useState } from "react";
import {
  Sparkles,
  Activity,
  Users,
  HandCoins,
  Clock,
  Check,
  X,
  Send,
  ShieldCheck,
  AlertTriangle,
  Loader2,
} from "lucide-react";
import {
  getCampaignHealth,
  proposeCampaignHealthActions,
  generateCampaignPlan,
  proposeCampaignPlan,
  getActivityVolunteerMatches,
  proposeActivityVolunteerInvite,
  getCampaignDonationsCoverage,
  proposeCampaignDonationLink,
  getCampaignAttendanceAudit,
  confirmAgentAction,
  rejectAgentAction,
} from "../../services/agentService";
import "./CampaignAgentsPanel.css";

function ProposalRow({ proposal, onDecision, busyId }) {
  const isPending = proposal.status === "pending";
  const isBusy = busyId === proposal.id;
  return (
    <div className={`cap-proposal-box ${proposal.status}`}>
      <div className="cap-item-main">
        <div className="cap-item-title">
          #{proposal.id} · {proposal.title}
        </div>
        <div className="cap-item-sub">
          {proposal.description}
          {proposal.execution_result?.message ? ` — ${proposal.execution_result.message}` : ""}
        </div>
      </div>
      <div className="cap-actions-inline">
        {isPending ? (
          <>
            <button
              type="button"
              className="cap-btn approve"
              disabled={isBusy}
              onClick={() => onDecision(proposal.id, "confirm")}
            >
              <Check size={13} /> Aprobar
            </button>
            <button
              type="button"
              className="cap-btn reject"
              disabled={isBusy}
              onClick={() => onDecision(proposal.id, "reject")}
            >
              <X size={13} /> Rechazar
            </button>
          </>
        ) : (
          <span className={`cap-badge ${proposal.status === "executed" ? "low" : "critical"}`}>
            {proposal.status === "executed" ? "Ejecutada" : "Rechazada"}
          </span>
        )}
      </div>
    </div>
  );
}

/**
 * Modal de Inteligencia de una Campaña específica:
 * - Salud y Riesgo de Meta (determinista, sin LLM) + propuestas HITL
 * - Planificador IA (Copilot: actividades + habilidades + comunicado) + propuestas HITL
 */
export function CampaignIntelligenceModal({ campaign, onClose, onDataChanged, showToast }) {
  const [tab, setTab] = useState("health");
  const [health, setHealth] = useState(null);
  const [loadingHealth, setLoadingHealth] = useState(false);

  const [planPrompt, setPlanPrompt] = useState("");
  const [plan, setPlan] = useState(null);
  const [loadingPlan, setLoadingPlan] = useState(false);

  const [proposals, setProposals] = useState([]);
  const [busyAction, setBusyAction] = useState(false);
  const [busyProposalId, setBusyProposalId] = useState(null);

  useEffect(() => {
    if (!campaign) return;
    setLoadingHealth(true);
    getCampaignHealth(campaign.id)
      .then(setHealth)
      .catch(() => showToast?.("No se pudo calcular la salud de la campaña.", "error"))
      .finally(() => setLoadingHealth(false));
  }, [campaign]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleProposeHealth = async () => {
    try {
      setBusyAction(true);
      const res = await proposeCampaignHealthActions(campaign.id);
      if (res.proposals?.length) {
        setProposals((prev) => [...res.proposals, ...prev]);
        showToast?.(`Se generaron ${res.proposals.length} propuesta(s) HITL.`, "success");
      } else {
        showToast?.("No hay nuevas propuestas pendientes para esta campaña.", "info");
      }
    } catch {
      showToast?.("Error al generar propuestas de salud.", "error");
    } finally {
      setBusyAction(false);
    }
  };

  const handleGeneratePlan = async () => {
    try {
      setLoadingPlan(true);
      const res = await generateCampaignPlan(campaign.id, planPrompt);
      setPlan(res);
    } catch {
      showToast?.("Error al generar el plan de campaña.", "error");
    } finally {
      setLoadingPlan(false);
    }
  };

  const handleProposePlan = async () => {
    if (!plan) return;
    try {
      setBusyAction(true);
      const res = await proposeCampaignPlan(campaign.id, plan);
      if (res.proposals?.length) {
        setProposals((prev) => [...res.proposals, ...prev]);
        showToast?.(`Se crearon ${res.proposals.length} propuesta(s) HITL del plan.`, "success");
      }
    } catch {
      showToast?.("Error al crear propuestas del plan.", "error");
    } finally {
      setBusyAction(false);
    }
  };

  const handleDecision = async (proposalId, decision) => {
    try {
      setBusyProposalId(proposalId);
      const res =
        decision === "confirm"
          ? await confirmAgentAction(proposalId)
          : await rejectAgentAction(proposalId);
      setProposals((prev) =>
        prev.map((p) => (p.id === proposalId ? res.proposal : p))
      );
      showToast?.(res.message || "Decisión registrada.", "success");
      if (decision === "confirm") {
        onDataChanged?.();
        const refreshed = await getCampaignHealth(campaign.id);
        setHealth(refreshed);
      }
    } catch (err) {
      showToast?.(err.response?.data?.error || "No se pudo procesar la propuesta.", "error");
    } finally {
      setBusyProposalId(null);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="cap-modal" onClick={(e) => e.stopPropagation()}>
        <div className="cap-modal-header">
          <h3>
            <Sparkles size={18} color="#0d9488" />
            Agentes IA · {campaign?.title}
          </h3>
          <button type="button" className="cap-close-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="cap-tabs">
          <button
            type="button"
            className={`cap-tab ${tab === "health" ? "active" : ""}`}
            onClick={() => setTab("health")}
          >
            <Activity size={14} /> Salud y Riesgo (sin LLM)
          </button>
          <button
            type="button"
            className={`cap-tab ${tab === "planner" ? "active" : ""}`}
            onClick={() => setTab("planner")}
          >
            <Sparkles size={14} /> Asistente Planificador IA
          </button>
        </div>

        <div className="cap-body">
          {tab === "health" && (
            loadingHealth ? (
              <div className="cap-empty">Calculando métricas operativas...</div>
            ) : health ? (
              <>
                <div className="cap-kpi-grid">
                  <div className="cap-kpi">
                    <span>Nivel de Riesgo</span>
                    <strong>
                      {health.risk_score != null ? `${health.risk_score}/100` : "N/A"}{" "}
                      <span className={`cap-badge ${health.level}`}>{health.level_label}</span>
                    </strong>
                  </div>
                  <div className="cap-kpi">
                    <span>Avance Meta</span>
                    <strong>
                      {health.metrics?.progress_pct != null ? `${health.metrics.progress_pct}%` : "Sin meta"}
                    </strong>
                  </div>
                  <div className="cap-kpi">
                    <span>Proyección Cierre</span>
                    <strong>
                      {health.metrics?.projected_pct != null ? `${health.metrics.projected_pct}%` : "—"}
                    </strong>
                  </div>
                  <div className="cap-kpi">
                    <span>Cobertura Cupos</span>
                    <strong>
                      {health.metrics?.volunteer_coverage_pct != null
                        ? `${health.metrics.volunteer_coverage_pct}%`
                        : "Sin act."}
                    </strong>
                  </div>
                </div>

                <div className="cap-card">
                  <h4><AlertTriangle size={15} color="#f59e0b" /> Diagnóstico del Agente</h4>
                  <ul className="cap-list">
                    {(health.reasons || []).map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                </div>

                <div className="cap-card">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
                    <h4 style={{ margin: 0 }}><ShieldCheck size={15} color="#0d9488" /> Acciones Recomendadas (HITL)</h4>
                    {health.recommended_actions?.some((a) => a.proposable) && (
                      <button
                        type="button"
                        className="cap-btn primary"
                        disabled={busyAction}
                        onClick={handleProposeHealth}
                      >
                        <Send size={13} /> {busyAction ? "Creando..." : "Generar Propuestas HITL"}
                      </button>
                    )}
                  </div>
                  {health.recommended_actions?.length ? (
                    <ul className="cap-list">
                      {health.recommended_actions.map((a, idx) => (
                        <li key={idx}>{a.label}</li>
                      ))}
                    </ul>
                  ) : (
                    <div className="cap-item-sub">No se requieren medidas correctivas por ahora.</div>
                  )}
                </div>
              </>
            ) : null
          )}

          {tab === "planner" && (
            <>
              <div className="cap-card">
                <h4><Sparkles size={15} color="#7c3aed" /> Planificador de Actividades y Comunicado</h4>
                <div className="cap-prompt-row">
                  <input
                    type="text"
                    placeholder="Indicaciones opcionales (ej. enfocar en fin de semana, zona sur)..."
                    value={planPrompt}
                    onChange={(e) => setPlanPrompt(e.target.value)}
                  />
                  <button
                    type="button"
                    className="cap-btn ai"
                    disabled={loadingPlan}
                    onClick={handleGeneratePlan}
                  >
                    {loadingPlan ? <Loader2 size={14} className="spin" /> : <Sparkles size={14} />}
                    {loadingPlan ? "Generando..." : "Generar Plan IA"}
                  </button>
                </div>
              </div>

              {plan && (
                <>
                  <div className="cap-card">
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
                      <h4 style={{ margin: 0 }}>
                        Actividades Sugeridas ({plan.activities?.length || 0}) ·{" "}
                        <span className="cap-badge low">{plan.source === "llm" ? "IA Generativa" : "Plan Base"}</span>
                      </h4>
                      <button
                        type="button"
                        className="cap-btn primary"
                        disabled={busyAction}
                        onClick={handleProposePlan}
                      >
                        <ShieldCheck size={14} /> Crear Propuestas HITL
                      </button>
                    </div>

                    {(plan.activities || []).map((act, idx) => (
                      <div key={idx} className="cap-item-row">
                        <div className="cap-item-main">
                          <div className="cap-item-title">{act.title}</div>
                          <div className="cap-item-sub">{act.description}</div>
                          <div className="cap-item-sub" style={{ marginTop: 4 }}>
                            Cupos: <strong>{act.required_volunteers}</strong> · Día +{act.offset_days} ·{" "}
                            {act.duration_hours}h
                            {act.skills?.length ? ` · Habilidades: ${act.skills.join(", ")}` : ""}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  {plan.announcement && (
                    <div className="cap-card">
                      <h4>Borrador de Comunicado Inicial</h4>
                      <div className="cap-item-title">{plan.announcement.title}</div>
                      <div className="cap-item-sub">{plan.announcement.content}</div>
                    </div>
                  )}
                </>
              )}
            </>
          )}

          {proposals.length > 0 && (
            <div className="cap-card">
              <h4><ShieldCheck size={15} color="#0d9488" /> Propuestas Generadas (Confirmación Humana)</h4>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {proposals.map((p) => (
                  <ProposalRow
                    key={p.id}
                    proposal={p}
                    busyId={busyProposalId}
                    onDecision={handleDecision}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Modal de Hub Global de Agentes en /campaigns:
 * - Cobertura de Donaciones Libres (donations_agent)
 * - Auditoría de Asistencia y Mejores Franjas Horarias (attendance_agent)
 */
export function CampaignAgentsHubModal({ onClose, onDataChanged, showToast }) {
  const [tab, setTab] = useState("donations");
  const [coverage, setCoverage] = useState(null);
  const [audit, setAudit] = useState(null);
  const [loading, setLoading] = useState(false);
  const [proposals, setProposals] = useState([]);
  const [busyId, setBusyId] = useState(null);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      getCampaignDonationsCoverage(10).catch(() => null),
      getCampaignAttendanceAudit(null, 72).catch(() => null),
    ])
      .then(([cov, aud]) => {
        setCoverage(cov);
        setAudit(aud);
      })
      .finally(() => setLoading(false));
  }, []);

  const handleProposeDonation = async (item) => {
    try {
      const res = await proposeCampaignDonationLink({
        donation_id: item.donation_id,
        campaign_id: item.campaign_id,
        reason: item.reasons.join(" "),
      });
      if (res.proposals?.length) {
        setProposals((prev) => [...res.proposals, ...prev]);
        showToast?.("Propuesta de vinculación creada (HITL).", "success");
      } else {
        showToast?.("Ya existe una propuesta pendiente para esta donación.", "info");
      }
    } catch {
      showToast?.("No se pudo crear la propuesta de vinculación.", "error");
    }
  };

  const handleDecision = async (proposalId, decision) => {
    try {
      setBusyId(proposalId);
      const res =
        decision === "confirm"
          ? await confirmAgentAction(proposalId)
          : await rejectAgentAction(proposalId);
      setProposals((prev) =>
        prev.map((p) => (p.id === proposalId ? res.proposal : p))
      );
      showToast?.(res.message || "Decisión registrada.", "success");
      if (decision === "confirm") {
        onDataChanged?.();
        const cov = await getCampaignDonationsCoverage(10);
        setCoverage(cov);
      }
    } catch (err) {
      showToast?.(err.response?.data?.error || "Error al procesar propuesta.", "error");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="cap-modal" onClick={(e) => e.stopPropagation()}>
        <div className="cap-modal-header">
          <h3>
            <Sparkles size={18} color="#4f46e5" />
            Centro de Agentes de Campañas
          </h3>
          <button type="button" className="cap-close-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="cap-tabs">
          <button
            type="button"
            className={`cap-tab ${tab === "donations" ? "active" : ""}`}
            onClick={() => setTab("donations")}
          >
            <HandCoins size={14} /> Cobertura de Donaciones
          </button>
          <button
            type="button"
            className={`cap-tab ${tab === "attendance" ? "active" : ""}`}
            onClick={() => setTab("attendance")}
          >
            <Clock size={14} /> Auditoría de Asistencia
          </button>
        </div>

        <div className="cap-body">
          {loading ? (
            <div className="cap-empty">Ejecutando análisis de agentes...</div>
          ) : tab === "donations" ? (
            <>
              <div className="cap-kpi-grid">
                <div className="cap-kpi">
                  <span>Donaciones Libres</span>
                  <strong>{coverage?.free_donations_count ?? 0}</strong>
                </div>
                <div className="cap-kpi">
                  <span>Cruces Sugeridos</span>
                  <strong>{coverage?.suggestions?.length ?? 0}</strong>
                </div>
                <div className="cap-kpi">
                  <span>Campañas con Brecha</span>
                  <strong>{coverage?.campaign_gaps?.length ?? 0}</strong>
                </div>
              </div>

              <div className="cap-card">
                <h4><HandCoins size={15} color="#0d9488" /> Donaciones Libres Compatibles</h4>
                {coverage?.suggestions?.length ? (
                  coverage.suggestions.map((s) => (
                    <div key={s.donation_id} className="cap-item-row">
                      <div className="cap-item-main">
                        <div className="cap-item-title">
                          Donación #{s.donation_id} → {s.campaign_title}{" "}
                          <span className="cap-badge low">Afinidad {s.score}%</span>
                        </div>
                        <div className="cap-item-sub">
                          {s.money_amount > 0 ? `Bs ${s.money_amount} · ` : ""}
                          {s.items?.length ? `Ítems: ${s.items.join(", ")} · ` : ""}
                          {s.reasons.join(" ")}
                        </div>
                      </div>
                      <div className="cap-actions-inline">
                        <button
                          type="button"
                          className="cap-btn primary"
                          disabled={s.already_proposed}
                          onClick={() => handleProposeDonation(s)}
                        >
                          <ShieldCheck size={13} />
                          {s.already_proposed ? "Ya propuesta" : "Proponer HITL"}
                        </button>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="cap-empty">No hay donaciones libres pendientes de vincular a campañas.</div>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="cap-kpi-grid">
                <div className="cap-kpi">
                  <span>Asistencia Histórica</span>
                  <strong>{Math.round((audit?.global_attendance_rate || 0) * 100)}%</strong>
                </div>
                <div className="cap-kpi">
                  <span>Registros Auditados</span>
                  <strong>{audit?.historical_samples ?? 0}</strong>
                </div>
                <div className="cap-kpi">
                  <span>Actividades 72h</span>
                  <strong>{audit?.upcoming?.length ?? 0}</strong>
                </div>
              </div>

              {audit?.recommendations?.length > 0 && (
                <div className="cap-card">
                  <h4>Recomendaciones Estadísticas</h4>
                  <ul className="cap-list">
                    {audit.recommendations.map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="cap-card">
                <h4><Clock size={15} color="#f59e0b" /> Actividades Próximas (72h)</h4>
                {audit?.upcoming?.length ? (
                  audit.upcoming.map((u) => (
                    <div key={u.activity_id} className="cap-item-row">
                      <div className="cap-item-main">
                        <div className="cap-item-title">
                          {u.title} ({u.campaign_title}){" "}
                          <span className={`cap-badge ${u.level}`}>{u.level.toUpperCase()}</span>
                        </div>
                        <div className="cap-item-sub">
                          En {u.hours_left}h · Confirmados: {u.confirmed}/{u.required} · Asistencia esperada:{" "}
                          <strong>{u.expected_attendance}</strong>
                          {u.recruit_target > 0 ? ` · Reclutar ${u.recruit_target} más` : ""}
                        </div>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="cap-empty">No hay actividades programadas en las próximas 72 horas.</div>
                )}
              </div>
            </>
          )}

          {proposals.length > 0 && (
            <div className="cap-card">
              <h4><ShieldCheck size={15} color="#0d9488" /> Propuestas HITL</h4>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {proposals.map((p) => (
                  <ProposalRow
                    key={p.id}
                    proposal={p}
                    busyId={busyId}
                    onDecision={handleDecision}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Modal de Matchmaker de Voluntarios para una Actividad de Campaña (utilidad multi-criterio + HITL).
 */
export function ActivityVolunteerMatcherModal({ activity, onClose, showToast }) {
  const [candidates, setCandidates] = useState([]);
  const [loading, setLoading] = useState(false);
  const [proposals, setProposals] = useState([]);
  const [busyId, setBusyId] = useState(null);

  useEffect(() => {
    if (!activity) return;
    setLoading(true);
    getActivityVolunteerMatches(activity.id, 8)
      .then((res) => setCandidates(res.candidates || []))
      .catch(() => showToast?.("Error al buscar voluntarios ideales.", "error"))
      .finally(() => setLoading(false));
  }, [activity]); // eslint-disable-line react-hooks/exhaustive-deps

  const handlePropose = async (payload) => {
    try {
      const res = await proposeActivityVolunteerInvite(activity.id, payload);
      if (res.proposals?.length) {
        setProposals((prev) => [...res.proposals, ...prev]);
        showToast?.(`Se crearon ${res.proposals.length} propuesta(s) de invitación HITL.`, "success");
      } else {
        showToast?.("Ya existe una propuesta pendiente para este candidato.", "info");
      }
    } catch {
      showToast?.("No se pudo crear la propuesta de invitación.", "error");
    }
  };

  const handleDecision = async (proposalId, decision) => {
    try {
      setBusyId(proposalId);
      const res =
        decision === "confirm"
          ? await confirmAgentAction(proposalId)
          : await rejectAgentAction(proposalId);
      setProposals((prev) =>
        prev.map((p) => (p.id === proposalId ? res.proposal : p))
      );
      showToast?.(res.message || "Decisión registrada.", "success");
    } catch (err) {
      showToast?.(err.response?.data?.error || "Error al procesar la invitación.", "error");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="cap-modal" onClick={(e) => e.stopPropagation()}>
        <div className="cap-modal-header">
          <h3>
            <Users size={18} color="#0d9488" />
            Voluntarios Ideales · {activity?.title}
          </h3>
          <button type="button" className="cap-close-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="cap-body">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span className="cap-item-sub">
              Evaluación por habilidades, ciudad, distancia GPS (Haversine), carga y confiabilidad histórica.
            </span>
            {candidates.length > 0 && (
              <button
                type="button"
                className="cap-btn ai"
                onClick={() => handlePropose({ top_n: 3, min_score: 50 })}
              >
                <Send size={13} /> Proponer Top 3 (HITL)
              </button>
            )}
          </div>

          {loading ? (
            <div className="cap-empty">Evaluando voluntarios compatibles...</div>
          ) : candidates.length === 0 ? (
            <div className="cap-empty">No se encontraron voluntarios disponibles para esta actividad.</div>
          ) : (
            candidates.map((c) => (
              <div key={c.volunteer_id} className="cap-item-row">
                <div className="cap-item-main">
                  <div className="cap-item-title">
                    {c.username} ({c.email}){" "}
                    <span className={`cap-badge ${c.score >= 70 ? "low" : c.score >= 50 ? "medium" : "high"}`}>
                      Match {c.score}%
                    </span>
                    {c.distance_km != null && (
                      <span className="cap-badge inactive" style={{ marginLeft: 6 }}>
                        {c.distance_km} km
                      </span>
                    )}
                  </div>
                  <div className="cap-item-sub">{(c.reasoning || []).join(" ")}</div>
                </div>
                <div className="cap-actions-inline">
                  <button
                    type="button"
                    className="cap-btn primary"
                    onClick={() =>
                      handlePropose({
                        volunteer_id: c.volunteer_id,
                        reason: `Match ${c.score}% en '${activity.title}'.`,
                      })
                    }
                  >
                    <ShieldCheck size={13} /> Proponer Invitación
                  </button>
                </div>
              </div>
            ))
          )}

          {proposals.length > 0 && (
            <div className="cap-card">
              <h4><ShieldCheck size={15} color="#0d9488" /> Propuestas de Invitación (HITL)</h4>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {proposals.map((p) => (
                  <ProposalRow
                    key={p.id}
                    proposal={p}
                    busyId={busyId}
                    onDecision={handleDecision}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
