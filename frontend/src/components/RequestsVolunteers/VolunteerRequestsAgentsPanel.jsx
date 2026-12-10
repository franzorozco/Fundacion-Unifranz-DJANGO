import React, { useCallback, useEffect, useState } from "react";
import {
  Bot,
  X,
  Award,
  AlertTriangle,
  Compass,
  Check,
  Loader2,
  RefreshCw,
  Send,
  HeartPulse,
  FileWarning,
  Clock,
} from "lucide-react";
import {
  getVolunteerIntakeRanking,
  proposeApproveVolunteerApplication,
  getVolunteerIntakeRisks,
  runVolunteerIntakeRisksScan,
  getVolunteerOnboardingMatches,
  confirmAgentAction,
  rejectAgentAction,
} from "../../services/agentService";
import "../campañas/CampaignAgentsPanel.css";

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
              className="cap-btn approve"
              disabled={isBusy}
              onClick={() => onDecision(proposal.id, "confirm")}
            >
              <Check size={14} /> Aprobar
            </button>
            <button
              className="cap-btn reject"
              disabled={isBusy}
              onClick={() => onDecision(proposal.id, "reject")}
            >
              <X size={14} /> Rechazar
            </button>
          </>
        ) : (
          <span className={`cap-badge ${proposal.status === "executed" ? "ok" : "inactive"}`}>
            {proposal.status === "executed" ? "Ejecutada" : "Rechazada"}
          </span>
        )}
      </div>
    </div>
  );
}

export default function VolunteerRequestsAgentsPanel({
  isOpen,
  initialTab = "ranking",
  focusApplicationId = null,
  applications = [],
  onClose,
  onApplicationsUpdated,
}) {
  const [tab, setTab] = useState(initialTab);
  const [selectedAppId, setSelectedAppId] = useState(focusApplicationId || "");
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [ranking, setRanking] = useState(null);
  const [risks, setRisks] = useState(null);
  const [onboarding, setOnboarding] = useState(null);
  const [proposals, setProposals] = useState([]);

  useEffect(() => {
    if (isOpen && initialTab) setTab(initialTab);
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (focusApplicationId) {
      setSelectedAppId(String(focusApplicationId));
    } else if (!selectedAppId && applications.length > 0) {
      setSelectedAppId(String(applications[0].id));
    }
  }, [focusApplicationId, applications, selectedAppId]);

  const loadTab = useCallback(
    async (targetTab) => {
      if (!isOpen) return;
      setLoading(true);
      setError("");
      try {
        if (targetTab === "ranking") {
          const data = await getVolunteerIntakeRanking("open", 30);
          setRanking(data);
        } else if (targetTab === "risks") {
          const data = await getVolunteerIntakeRisks(48);
          setRisks(data);
        } else if (targetTab === "onboarding") {
          const targetId = selectedAppId || applications[0]?.id;
          if (targetId) {
            const data = await getVolunteerOnboardingMatches(targetId, 6);
            setOnboarding(data);
          } else {
            setOnboarding(null);
          }
        }
      } catch (err) {
        setError(err?.response?.data?.error || "No se pudo consultar al agente de admisión.");
      } finally {
        setLoading(false);
      }
    },
    [isOpen, selectedAppId, applications]
  );

  useEffect(() => {
    if (isOpen) {
      loadTab(tab);
    }
  }, [isOpen, tab, loadTab]);

  if (!isOpen) return null;

  const appendProposals = (list) => {
    if (!Array.isArray(list) || !list.length) return;
    setProposals((prev) => {
      const seen = new Set(prev.map((p) => p.id));
      return [...list.filter((p) => !seen.has(p.id)), ...prev];
    });
  };

  const handleDecision = async (proposalId, action) => {
    setBusyId(proposalId);
    setError("");
    try {
      const res =
        action === "confirm"
          ? await confirmAgentAction(proposalId)
          : await rejectAgentAction(proposalId);
      const updated = res?.proposal;
      if (updated) {
        setProposals((prev) => prev.map((p) => (p.id === proposalId ? updated : p)));
      }
      if (action === "confirm" && onApplicationsUpdated) {
        onApplicationsUpdated();
        loadTab("ranking");
      }
    } catch (err) {
      setError(err?.response?.data?.error || "Error procesando confirmación HITL.");
    } finally {
      setBusyId(null);
    }
  };

  const handleProposeApprove = async (appItem) => {
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const res = await proposeApproveVolunteerApplication(
        appItem.application_id,
        (appItem.reasons || []).join(" ")
      );
      appendProposals(res?.proposals || []);
      setNotice(`Propuesta HITL generada para aprobar a ${appItem.full_name}. Confirma abajo.`);
    } catch (err) {
      setError(err?.response?.data?.error || "No se pudo crear la propuesta HITL.");
    } finally {
      setLoading(false);
    }
  };

  const handleRunScan = async () => {
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const res = await runVolunteerIntakeRisksScan();
      setNotice(`Escáner proactivo completado: ${res.new_alerts_created || 0} alerta(s) nueva(s).`);
      await loadTab("risks");
    } catch {
      setError("No se pudo ejecutar el escáner proactivo.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-overlay" style={{ zIndex: 2100 }}>
      <div className="cap-modal" style={{ width: "860px" }}>
        <div className="cap-modal-header">
          <h3>
            <Bot size={18} color="#0d9488" />
            Centro Multi-Agente de Admisión y Onboarding
          </h3>
          <button className="cap-close-btn" onClick={onClose} title="Cerrar">
            <X size={16} />
          </button>
        </div>

        <div className="cap-tabs">
          <button
            className={`cap-tab ${tab === "ranking" ? "active" : ""}`}
            onClick={() => setTab("ranking")}
          >
            <Award size={14} /> Screening &amp; Idoneidad
          </button>
          <button
            className={`cap-tab ${tab === "risks" ? "active" : ""}`}
            onClick={() => setTab("risks")}
          >
            <AlertTriangle size={14} /> Riesgos, Salud y SLA
          </button>
          <button
            className={`cap-tab ${tab === "onboarding" ? "active" : ""}`}
            onClick={() => setTab("onboarding")}
          >
            <Compass size={14} /> Onboarding Inmediato
          </button>
        </div>

        <div className="cap-body">
          {error && (
            <div className="cap-proposal-box rejected" style={{ fontSize: "0.82rem", color: "#b91c1c" }}>
              {error}
            </div>
          )}
          {notice && (
            <div className="cap-proposal-box executed" style={{ fontSize: "0.82rem", color: "#15803d" }}>
              {notice}
            </div>
          )}

          {loading && (
            <div className="cap-empty" style={{ display: "flex", justifyContent: "center", gap: 8 }}>
              <Loader2 size={16} className="spin" /> Evaluando postulantes con agentes...
            </div>
          )}

          {/* TAB 1: SCREENING Y RANKING DE IDONEIDAD */}
          {!loading && tab === "ranking" && ranking && (
            <>
              <div className="cap-kpi-grid">
                <div className="cap-kpi">
                  <span>Postulaciones Abiertas</span>
                  <strong>{ranking.count || 0}</strong>
                </div>
                <div className="cap-kpi">
                  <span>Alta Idoneidad (≥75)</span>
                  <strong>{ranking.high_fit_count || 0}</strong>
                </div>
                <div className="cap-kpi">
                  <span>Ciudades con Déficit</span>
                  <strong>{Object.keys(ranking.city_demand || {}).length}</strong>
                </div>
              </div>

              {(ranking.applications || []).length === 0 ? (
                <div className="cap-empty">No hay postulaciones abiertas pendientes de evaluación.</div>
              ) : (
                (ranking.applications || []).map((app) => (
                  <div key={app.application_id} className="cap-item-row">
                    <div className="cap-item-main">
                      <div className="cap-item-title">
                        #{app.application_id} · {app.full_name} ({app.ciudad} · {app.disponibilidad})
                      </div>
                      <div className="cap-item-sub">
                        Ocupación: <strong>{app.ocupacion}</strong> · Áreas: {(app.detected_skills || []).join(", ")}
                        <br />
                        <strong>Sugerencia:</strong> {app.recommended_action}. {(app.reasons || []).join(" ")}
                      </div>
                    </div>
                    <div className="cap-actions-inline">
                      <span
                        className={`cap-badge ${
                          app.tier === "high" ? "ok" : app.tier === "medium" ? "medium" : "inactive"
                        }`}
                      >
                        Score {app.suitability_score}/100
                      </span>
                      <button
                        className="cap-btn ghost"
                        onClick={() => {
                          setSelectedAppId(String(app.application_id));
                          setTab("onboarding");
                        }}
                      >
                        Onboarding
                      </button>
                      <button className="cap-btn primary" onClick={() => handleProposeApprove(app)}>
                        <Send size={13} /> Proponer Aprobación
                      </button>
                    </div>
                  </div>
                ))
              )}
            </>
          )}

          {/* TAB 2: RIESGOS, SALUD Y SLA */}
          {!loading && tab === "risks" && risks && (
            <>
              <div className="cap-prompt-row" style={{ justifyContent: "space-between", alignItems: "center" }}>
                <div className="cap-item-sub">
                  Control preventivo de SLA &gt;48h, restricciones médicas declaradas y documentación incompleta.
                </div>
                <button className="cap-btn primary" onClick={handleRunScan}>
                  <AlertTriangle size={13} /> Ejecutar Escáner Proactivo
                </button>
              </div>

              <div className="cap-card">
                <h4>
                  <Clock size={15} color="#d97706" /> SLA Vencido (&gt;48h sin revisar) ({risks.sla_breaches_count || 0})
                </h4>
                {(risks.sla_breaches || []).length === 0 ? (
                  <div className="cap-empty">Todas las postulaciones están dentro del tiempo SLA.</div>
                ) : (
                  (risks.sla_breaches || []).map((sl) => (
                    <div key={sl.application_id} className="cap-item-row">
                      <div className="cap-item-main">
                        <div className="cap-item-title">#{sl.application_id} · {sl.full_name} ({sl.ciudad})</div>
                        <div className="cap-item-sub">Lleva {sl.wait_hours} horas en estado pendiente.</div>
                      </div>
                      <span className={`cap-badge ${sl.severity}`}>{sl.wait_hours}h</span>
                    </div>
                  ))
                )}
              </div>

              <div className="cap-card">
                <h4>
                  <HeartPulse size={15} color="#dc2626" /> Notas Médicas / Salud Declarada ({risks.health_alerts_count || 0})
                </h4>
                {(risks.health_alerts || []).length === 0 ? (
                  <div className="cap-empty">Sin restricciones de salud reportadas en postulaciones abiertas.</div>
                ) : (
                  (risks.health_alerts || []).map((hl) => (
                    <div key={hl.application_id} className="cap-item-row">
                      <div className="cap-item-main">
                        <div className="cap-item-title">#{hl.application_id} · {hl.full_name}</div>
                        <div className="cap-item-sub">
                          <strong>Nota:</strong> {hl.health_note} · <em>{hl.guidance}</em>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="cap-card">
                <h4>
                  <FileWarning size={15} color="#7c3aed" /> Documentación o Requisitos Pendientes ({risks.doc_alerts_count || 0})
                </h4>
                {(risks.doc_alerts || []).length === 0 ? (
                  <div className="cap-empty">Toda la documentación y consentimientos legales están completos.</div>
                ) : (
                  (risks.doc_alerts || []).map((da) => (
                    <div key={da.application_id} className="cap-item-row">
                      <div className="cap-item-main">
                        <div className="cap-item-title">#{da.application_id} · {da.full_name} ({da.ciudad})</div>
                        <div className="cap-item-sub">Falta / revisar: {(da.issues || []).join(", ")}</div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </>
          )}

          {/* TAB 3: ONBOARDING INMEDIATO */}
          {!loading && tab === "onboarding" && (
            <>
              <div className="cap-prompt-row">
                <select
                  value={selectedAppId}
                  onChange={(e) => setSelectedAppId(e.target.value)}
                  style={{
                    flex: 1,
                    minWidth: 220,
                    padding: "8px 12px",
                    borderRadius: 9,
                    border: "1px solid #cbd5e1",
                    fontSize: "0.84rem",
                  }}
                >
                  {applications.map((a) => (
                    <option key={a.id} value={a.id}>
                      #{a.id} · {a.nombre} {a.apellido} ({a.ciudad} · {a.ocupacion})
                    </option>
                  ))}
                </select>
                <button className="cap-btn ghost" onClick={() => loadTab("onboarding")}>
                  <RefreshCw size={13} /> Buscar Destinos
                </button>
              </div>

              {onboarding && (
                <div className="cap-card">
                  <h4>
                    <Compass size={15} color="#0d9488" /> Primeras Asignaciones Compatibles para {onboarding.full_name}
                  </h4>
                  <div className="cap-item-sub" style={{ marginBottom: 10 }}>
                    Habilidades detectadas: <strong>{(onboarding.detected_skills || []).join(", ")}</strong>
                  </div>
                  {(onboarding.recommendations || []).length === 0 ? (
                    <div className="cap-empty">No hay tareas o actividades activas con cupos disponibles ahora.</div>
                  ) : (
                    (onboarding.recommendations || []).map((rec, idx) => (
                      <div key={`${rec.kind}-${rec.id}-${idx}`} className="cap-item-row">
                        <div className="cap-item-main">
                          <div className="cap-item-title">
                            [{rec.kind === "task" ? "Tarea" : "Actividad Campaña"}] {rec.title}
                          </div>
                          <div className="cap-item-sub">
                            {rec.city || "Ciudad flexible"} · Cupos abiertos: <strong>{rec.open_slots}</strong> ·{" "}
                            {(rec.reasons || []).join(" ")}
                          </div>
                        </div>
                        <span className={`cap-badge ${rec.match_score >= 70 ? "ok" : "medium"}`}>
                          Fit {rec.match_score}/100
                        </span>
                      </div>
                    ))
                  )}
                </div>
              )}
            </>
          )}

          {/* BANDEJA HITL */}
          {proposals.length > 0 && (
            <div className="cap-card">
              <h4>Propuestas HITL Pendientes de Aprobación</h4>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {proposals.map((p) => (
                  <ProposalRow key={p.id} proposal={p} busyId={busyId} onDecision={handleDecision} />
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
