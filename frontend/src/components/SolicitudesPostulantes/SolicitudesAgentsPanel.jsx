import React, { useCallback, useEffect, useState } from "react";
import {
  Bot,
  X,
  Users,
  AlertTriangle,
  Check,
  Loader2,
  Send,
  Clock,
  CalendarX,
  Sparkles,
} from "lucide-react";
import {
  getSolicitudesQueue,
  proposeSolicitudesApproval,
  getSolicitudesRisks,
  runSolicitudesRisksScan,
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

export default function SolicitudesAgentsPanel({
  isOpen,
  initialTab = "queue",
  onClose,
  onSolicitudesUpdated,
}) {
  const [tab, setTab] = useState(initialTab);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [queueData, setQueueData] = useState(null);
  const [risksData, setRisksData] = useState(null);
  const [proposals, setProposals] = useState([]);

  useEffect(() => {
    if (isOpen && initialTab) setTab(initialTab);
  }, [isOpen, initialTab]);

  const loadTab = useCallback(
    async (targetTab) => {
      if (!isOpen) return;
      setLoading(true);
      setError("");
      try {
        if (targetTab === "queue") {
          const data = await getSolicitudesQueue();
          setQueueData(data);
        } else if (targetTab === "risks") {
          const data = await getSolicitudesRisks(72, 48);
          setRisksData(data);
        }
      } catch (err) {
        setError(err?.response?.data?.error || "No se pudo consultar al agente de selección.");
      } finally {
        setLoading(false);
      }
    },
    [isOpen]
  );

  useEffect(() => {
    if (isOpen) loadTab(tab);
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
      if (action === "confirm" && onSolicitudesUpdated) {
        onSolicitudesUpdated();
        loadTab(tab);
      }
    } catch (err) {
      setError(err?.response?.data?.error || "Error procesando confirmación HITL.");
    } finally {
      setBusyId(null);
    }
  };

  const handleProposeOptimalForActivity = async (activityId) => {
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const res = await proposeSolicitudesApproval({ activity_id: activityId });
      appendProposals(res?.proposals || []);
      setNotice(`Se crearon ${res?.count || 0} propuesta(s) HITL óptimas (sin conflictos y respetando cupos).`);
    } catch (err) {
      setError("No se pudieron generar las propuestas HITL.");
    } finally {
      setLoading(false);
    }
  };

  const handleProposeSingle = async (cand) => {
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const res = await proposeSolicitudesApproval({
        activity_volunteer_id: cand.activity_volunteer_id,
        reason: cand.reasoning,
      });
      appendProposals(res?.proposals || []);
      setNotice(`Propuesta HITL generada para ${cand.full_name}. Confirma abajo.`);
    } catch (err) {
      setError("No se pudo generar la propuesta individual.");
    } finally {
      setLoading(false);
    }
  };

  const handleRunScan = async () => {
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const res = await runSolicitudesRisksScan();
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
            Centro Multi-Agente de Postulantes a Actividades
          </h3>
          <button className="cap-close-btn" onClick={onClose} title="Cerrar">
            <X size={16} />
          </button>
        </div>

        <div className="cap-tabs">
          <button
            className={`cap-tab ${tab === "queue" ? "active" : ""}`}
            onClick={() => setTab("queue")}
          >
            <Users size={14} /> Selección Óptima &amp; Cupos
          </button>
          <button
            className={`cap-tab ${tab === "risks" ? "active" : ""}`}
            onClick={() => setTab("risks")}
          >
            <AlertTriangle size={14} /> Riesgos &amp; Conflictos Horario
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
              <Loader2 size={16} className="spin" /> Evaluando colas y conflictos de horario...
            </div>
          )}

          {/* TAB 1: COLA OPTIMA POR ACTIVIDAD */}
          {!loading && tab === "queue" && queueData && (
            <>
              <div className="cap-kpi-grid">
                <div className="cap-kpi">
                  <span>Actividades con Cola</span>
                  <strong>{queueData.activities_count || 0}</strong>
                </div>
                <div className="cap-kpi">
                  <span>Postulantes Pendientes</span>
                  <strong>{queueData.pending_total || 0}</strong>
                </div>
              </div>

              {(queueData.queues || []).length === 0 ? (
                <div className="cap-empty">No hay postulantes pendientes de evaluación en este momento.</div>
              ) : (
                (queueData.queues || []).map((q) => (
                  <div key={q.activity_id} className="cap-card">
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
                      <div>
                        <h4 style={{ margin: 0 }}>{q.activity_title}</h4>
                        <div className="cap-item-sub">
                          {q.campaign_title || "Campaña"} · Cupos: <strong>{q.active_volunteers}/{q.required_volunteers}</strong> ({q.remaining_slots} libre(s))
                        </div>
                      </div>
                      {q.optimal_recommended_ids?.length > 0 && q.remaining_slots > 0 && (
                        <button
                          className="cap-btn primary"
                          onClick={() => handleProposeOptimalForActivity(q.activity_id)}
                        >
                          <Sparkles size={13} /> Proponer Selección Óptima ({q.optimal_recommended_ids.length})
                        </button>
                      )}
                    </div>

                    {(q.candidates || []).map((c) => (
                      <div key={c.activity_volunteer_id} className="cap-item-row">
                        <div className="cap-item-main">
                          <div className="cap-item-title">
                            {c.full_name} ({c.email})
                          </div>
                          <div className="cap-item-sub">
                            {c.reasoning}
                            {c.has_conflict && (
                              <span style={{ display: "block", color: "#b91c1c", fontWeight: 700, marginTop: 2 }}>
                                Conflicto horario con: {c.conflicts.map((cf) => cf.activity_title).join(", ")}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="cap-actions-inline">
                          <span className={`cap-badge ${c.has_conflict ? "critical" : c.is_recommended ? "ok" : "medium"}`}>
                            Match {c.match_score}%
                          </span>
                          {!c.has_conflict && q.remaining_slots > 0 && (
                            <button className="cap-btn ghost" onClick={() => handleProposeSingle(c)}>
                              <Send size={12} /> HITL
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                ))
              )}
            </>
          )}

          {/* TAB 2: RIESGOS Y CONFLICTOS */}
          {!loading && tab === "risks" && risksData && (
            <>
              <div className="cap-prompt-row" style={{ justifyContent: "space-between", alignItems: "center" }}>
                <div className="cap-item-sub">
                  Monitoreo de actividades próximas (&lt;72h), postulaciones estancadas (&gt;48h) y choques de horario.
                </div>
                <button className="cap-btn primary" onClick={handleRunScan}>
                  <AlertTriangle size={13} /> Ejecutar Escáner Proactivo
                </button>
              </div>

              <div className="cap-card">
                <h4>
                  <Clock size={15} color="#d97706" /> Actividades Próximas con Postulantes Pendientes ({risksData.urgent_count || 0})
                </h4>
                {(risksData.urgent_queues || []).length === 0 ? (
                  <div className="cap-empty">Sin actividades próximas con postulantes sin evaluar.</div>
                ) : (
                  (risksData.urgent_queues || []).map((uq) => (
                    <div key={uq.activity_id} className="cap-item-row">
                      <div className="cap-item-main">
                        <div className="cap-item-title">{uq.activity_title} ({uq.campaign_title})</div>
                        <div className="cap-item-sub">
                          Inicia en <strong>{uq.hours_to_start}h</strong> · {uq.pending_applicants} postulante(s) esperando respuesta
                        </div>
                      </div>
                      <span className="cap-badge high">Urgente</span>
                    </div>
                  ))
                )}
              </div>

              <div className="cap-card">
                <h4>
                  <CalendarX size={15} color="#dc2626" /> Conflictos de Horario Simultáneo ({risksData.conflicts_count || 0})
                </h4>
                {(risksData.schedule_conflicts || []).length === 0 ? (
                  <div className="cap-empty">No hay traslapes horarios detectados entre postulaciones pendientes.</div>
                ) : (
                  (risksData.schedule_conflicts || []).map((sc) => (
                    <div key={sc.activity_volunteer_id} className="cap-item-row">
                      <div className="cap-item-main">
                        <div className="cap-item-title">{sc.volunteer_name} → {sc.target_activity}</div>
                        <div className="cap-item-sub">
                          Se cruza con actividad ya aprobada: {sc.conflicting_with.map((x) => x.activity_title).join(", ")}
                        </div>
                      </div>
                      <span className="cap-badge critical">Conflicto</span>
                    </div>
                  ))
                )}
              </div>
            </>
          )}

          {proposals.length > 0 && (
            <div className="cap-card">
              <h4>Propuestas HITL Pendientes de Confirmación</h4>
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
