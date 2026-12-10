import React, { useCallback, useEffect, useState } from "react";
import {
  Bot,
  X,
  ShieldAlert,
  UserCheck,
  AlertTriangle,
  Route,
  Check,
  Loader2,
  MapPin,
  RefreshCw,
  Send,
  Copy,
} from "lucide-react";
import {
  getInventoryTriage,
  getHelpRequestVerifiersRecommendation,
  proposeVerifierAssignment,
  getHelpRequestRisks,
  runHelpRequestRisksScan,
  getVerificationRoute,
  confirmAgentAction,
  rejectAgentAction,
} from "../../services/agentService";
import "../../components/campañas/CampaignAgentsPanel.css";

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

export default function HelpRequestAgentsPanel({
  isOpen,
  initialTab = "triage",
  focusRequestId = null,
  requests = [],
  onClose,
  onRequestsUpdated,
}) {
  const [tab, setTab] = useState(initialTab);
  const [selectedReqId, setSelectedReqId] = useState(focusRequestId || "");
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [triage, setTriage] = useState(null);
  const [verifiersRec, setVerifiersRec] = useState(null);
  const [risks, setRisks] = useState(null);
  const [routeData, setRouteData] = useState(null);
  const [proposals, setProposals] = useState([]);
  const [routeCity, setRouteCity] = useState("");

  useEffect(() => {
    if (isOpen && initialTab) setTab(initialTab);
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (focusRequestId) {
      setSelectedReqId(String(focusRequestId));
    } else if (!selectedReqId && requests.length > 0) {
      const firstOpen = requests.find((r) => r.status === "pending" || r.status === "assigned") || requests[0];
      setSelectedReqId(String(firstOpen.id));
    }
  }, [focusRequestId, requests, selectedReqId]);

  const loadTab = useCallback(
    async (targetTab) => {
      if (!isOpen) return;
      setLoading(true);
      setError("");
      try {
        if (targetTab === "triage") {
          const data = await getInventoryTriage(25, "open");
          setTriage(data);
        } else if (targetTab === "verifiers") {
          const targetId = selectedReqId || requests[0]?.id;
          if (targetId) {
            const data = await getHelpRequestVerifiersRecommendation(targetId, 8);
            setVerifiersRec(data);
          } else {
            setVerifiersRec(null);
          }
        } else if (targetTab === "risks") {
          const data = await getHelpRequestRisks(30, 25);
          setRisks(data);
        } else if (targetTab === "route") {
          const data = await getVerificationRoute({ city: routeCity.trim(), maxStops: 10 });
          setRouteData(data);
        }
      } catch (err) {
        setError(err?.response?.data?.error || "No se pudo consultar al agente de solicitudes.");
      } finally {
        setLoading(false);
      }
    },
    [isOpen, selectedReqId, requests, routeCity]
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
      if (action === "confirm" && onRequestsUpdated) {
        onRequestsUpdated();
      }
    } catch (err) {
      setError(err?.response?.data?.error || "Error procesando la confirmación HITL.");
    } finally {
      setBusyId(null);
    }
  };

  const handleProposeVerifier = async (sup) => {
    if (!verifiersRec?.help_request_id) return;
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const res = await proposeVerifierAssignment(
        verifiersRec.help_request_id,
        sup.verifier_id,
        (sup.reasons || []).join(" ")
      );
      appendProposals(res?.proposals || []);
      setNotice(`Propuesta HITL generada para asignar a ${sup.full_name}. Aprueba abajo para confirmar.`);
    } catch (err) {
      setError(err?.response?.data?.error || "No se pudo generar la propuesta de asignación.");
    } finally {
      setLoading(false);
    }
  };

  const handleRunScan = async () => {
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const res = await runHelpRequestRisksScan();
      setNotice(`Escáner proactivo completado: ${res.new_alerts_created || 0} alerta(s) nueva(s) generada(s).`);
      await loadTab("risks");
    } catch {
      setError("No se pudo ejecutar el escáner proactivo.");
    } finally {
      setLoading(false);
    }
  };

  const urgencyBadgeClass = (level) => {
    if (level === "critical") return "critical";
    if (level === "high") return "high";
    if (level === "medium") return "medium";
    return "low";
  };

  return (
    <div className="modal-overlay" style={{ zIndex: 2100 }}>
      <div className="cap-modal" style={{ width: "860px" }}>
        <div className="cap-modal-header">
          <h3>
            <Bot size={18} color="#0d9488" />
            Centro Multi-Agente de Solicitudes y Verificación
          </h3>
          <button className="cap-close-btn" onClick={onClose} title="Cerrar">
            <X size={16} />
          </button>
        </div>

        <div className="cap-tabs">
          <button
            className={`cap-tab ${tab === "triage" ? "active" : ""}`}
            onClick={() => setTab("triage")}
          >
            <ShieldAlert size={14} /> Triaje SLA
          </button>
          <button
            className={`cap-tab ${tab === "verifiers" ? "active" : ""}`}
            onClick={() => setTab("verifiers")}
          >
            <UserCheck size={14} /> Despacho Verificadores
          </button>
          <button
            className={`cap-tab ${tab === "risks" ? "active" : ""}`}
            onClick={() => setTab("risks")}
          >
            <AlertTriangle size={14} /> Duplicados &amp; Riesgos
          </button>
          <button
            className={`cap-tab ${tab === "route" ? "active" : ""}`}
            onClick={() => setTab("route")}
          >
            <Route size={14} /> Ruta Verificación (2-opt)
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
              <Loader2 size={16} className="spin" /> Analizando solicitudes con agentes...
            </div>
          )}

          {/* TAB 1: TRIAJE SLA */}
          {!loading && tab === "triage" && triage && (
            <>
              <div className="cap-kpi-grid">
                <div className="cap-kpi">
                  <span>Solicitudes Abiertas</span>
                  <strong>{triage.count || 0}</strong>
                </div>
                <div className="cap-kpi">
                  <span>Prioridad Alta / Crítica</span>
                  <strong>{triage.critical_count || 0}</strong>
                </div>
                <div className="cap-kpi">
                  <span>Verificadas en Campo</span>
                  <strong>{triage.verified_count || 0}</strong>
                </div>
              </div>

              {(triage.requests || []).length === 0 ? (
                <div className="cap-empty">No hay solicitudes abiertas para priorizar.</div>
              ) : (
                (triage.requests || []).map((r) => (
                  <div key={r.help_request_id} className="cap-item-row">
                    <div className="cap-item-main">
                      <div className="cap-item-title">
                        #{r.help_request_id} · {r.title} ({r.ciudad})
                      </div>
                      <div className="cap-item-sub">
                        Estado: <strong>{r.status_label}</strong> · Espera: {r.wait_hours}h · Hogar: {r.household_size} pers.
                        {r.vulnerable_groups?.length > 0 && ` · Grupos: ${r.vulnerable_groups.join(", ")}`}
                        <br />
                        {(r.reasons || []).slice(0, 2).join(" ")}
                      </div>
                    </div>
                    <div className="cap-actions-inline">
                      <span className={`cap-badge ${urgencyBadgeClass(r.level)}`}>
                        IV {r.vulnerability_score}/100
                      </span>
                      {r.status === "pending" && (
                        <button
                          className="cap-btn primary"
                          onClick={() => {
                            setSelectedReqId(String(r.help_request_id));
                            setTab("verifiers");
                          }}
                        >
                          Despachar IA
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </>
          )}

          {/* TAB 2: DESPACHO DE VERIFICADORES */}
          {!loading && tab === "verifiers" && (
            <>
              <div className="cap-prompt-row">
                <select
                  value={selectedReqId}
                  onChange={(e) => setSelectedReqId(e.target.value)}
                  style={{
                    flex: 1,
                    minWidth: 220,
                    padding: "8px 12px",
                    borderRadius: 9,
                    border: "1px solid #cbd5e1",
                    fontSize: "0.84rem",
                  }}
                >
                  {requests.map((r) => (
                    <option key={r.id} value={r.id}>
                      #{r.id} · {r.title} ({r.ciudad}) [{r.status_display}]
                    </option>
                  ))}
                </select>
                <button className="cap-btn ghost" onClick={() => loadTab("verifiers")}>
                  <RefreshCw size={13} /> Recalcular
                </button>
              </div>

              {!verifiersRec || (verifiersRec.recommended || []).length === 0 ? (
                <div className="cap-empty">No se encontraron supervisores verificadores registrados.</div>
              ) : (
                (verifiersRec.recommended || []).map((sup) => (
                  <div key={sup.verifier_id} className="cap-item-row">
                    <div className="cap-item-main">
                      <div className="cap-item-title">
                        {sup.full_name} ({sup.email})
                      </div>
                      <div className="cap-item-sub">
                        Ciudad: <strong>{sup.ciudad || "No definida"}</strong> · Pendientes:{" "}
                        <strong>{sup.pending_assignments}</strong> · Completadas:{" "}
                        <strong>{sup.completed_verifications}</strong>
                        <br />
                        {(sup.reasons || []).join(" ")}
                      </div>
                    </div>
                    <div className="cap-actions-inline">
                      <span className={`cap-badge ${sup.match_score >= 70 ? "ok" : "medium"}`}>
                        Match {sup.match_score}/100
                      </span>
                      {sup.already_assigned ? (
                        <span className="cap-badge inactive">Ya asignado</span>
                      ) : (
                        <button className="cap-btn primary" onClick={() => handleProposeVerifier(sup)}>
                          <Send size={13} /> Proponer HITL
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </>
          )}

          {/* TAB 3: DUPLICADOS Y RIESGOS */}
          {!loading && tab === "risks" && risks && (
            <>
              <div className="cap-prompt-row" style={{ justifyContent: "space-between", alignItems: "center" }}>
                <div className="cap-item-sub">
                  Auditoría automática de teléfono repetido, proximidad &lt; 150 m, similitud léxica y SLA &gt; 24 h.
                </div>
                <button className="cap-btn primary" onClick={handleRunScan}>
                  <AlertTriangle size={13} /> Ejecutar Escáner Proactivo
                </button>
              </div>

              <div className="cap-card">
                <h4>
                  <Copy size={15} color="#d97706" /> Posibles Solicitudes Duplicadas ({risks.duplicates_count || 0})
                </h4>
                {(risks.duplicate_pairs || []).length === 0 ? (
                  <div className="cap-empty">No se detectaron pares duplicados en los últimos 30 días.</div>
                ) : (
                  (risks.duplicate_pairs || []).map((dp, i) => (
                    <div key={i} className="cap-item-row">
                      <div className="cap-item-main">
                        <div className="cap-item-title">
                          #{dp.request_a.id} "{dp.request_a.title}" ↔ #{dp.request_b.id} "{dp.request_b.title}"
                        </div>
                        <div className="cap-item-sub">{(dp.reasons || []).join(" ")}</div>
                      </div>
                      <span className={`cap-badge ${dp.similarity_score >= 75 ? "critical" : "high"}`}>
                        Riesgo {dp.similarity_score}%
                      </span>
                    </div>
                  ))
                )}
              </div>

              <div className="cap-card">
                <h4>
                  <AlertTriangle size={15} color="#dc2626" /> Vencimientos SLA sin Supervisor ({risks.sla_breaches_count || 0})
                </h4>
                {(risks.sla_breaches || []).length === 0 ? (
                  <div className="cap-empty">Todas las solicitudes recientes han sido asignadas dentro del SLA.</div>
                ) : (
                  (risks.sla_breaches || []).map((sl) => (
                    <div key={sl.help_request_id} className="cap-item-row">
                      <div className="cap-item-main">
                        <div className="cap-item-title">
                          #{sl.help_request_id} · {sl.title} ({sl.ciudad})
                        </div>
                        <div className="cap-item-sub">
                          {sl.request_type} · Esperando asignación hace <strong>{sl.wait_hours}h</strong>
                        </div>
                      </div>
                      <button
                        className="cap-btn primary"
                        onClick={() => {
                          setSelectedReqId(String(sl.help_request_id));
                          setTab("verifiers");
                        }}
                      >
                        Asignar IA
                      </button>
                    </div>
                  ))
                )}
              </div>
            </>
          )}

          {/* TAB 4: RUTA DE VERIFICACION */}
          {!loading && tab === "route" && (
            <>
              <div className="cap-prompt-row">
                <input
                  placeholder="Filtrar ciudad (ej. Cochabamba, La Paz)..."
                  value={routeCity}
                  onChange={(e) => setRouteCity(e.target.value)}
                />
                <button className="cap-btn primary" onClick={() => loadTab("route")}>
                  <RefreshCw size={13} /> Optimizar 2-opt
                </button>
              </div>

              {routeData && (
                <>
                  <div className="cap-kpi-grid">
                    <div className="cap-kpi">
                      <span>Visitas GPS</span>
                      <strong>{routeData.stops_count || 0}</strong>
                    </div>
                    <div className="cap-kpi">
                      <span>Distancia Total</span>
                      <strong>{routeData.total_distance_km || 0} km</strong>
                    </div>
                    <div className="cap-kpi">
                      <span>Ahorro 2-opt</span>
                      <strong>
                        {routeData.distance_saved_km || 0} km ({routeData.savings_pct || 0}%)
                      </strong>
                    </div>
                    <div className="cap-kpi">
                      <span>Duración Est.</span>
                      <strong>{routeData.estimated_duration_min || 0} min</strong>
                    </div>
                  </div>

                  {(routeData.ordered_stops || []).length === 0 ? (
                    <div className="cap-empty">
                      {routeData.message || "Sin solicitudes pendientes/asignadas con GPS para trazar ruta."}
                    </div>
                  ) : (
                    <div className="cap-card">
                      <h4>
                        <MapPin size={15} color="#0d9488" /> Orden Óptimo de Inspección en Campo
                      </h4>
                      {(routeData.ordered_stops || []).map((st) => (
                        <div key={st.help_request_id} className="cap-item-row">
                          <div className="cap-item-main">
                            <div className="cap-item-title">
                              Visita #{st.stop_number} · Solicitud #{st.help_request_id} — {st.contact_name}
                            </div>
                            <div className="cap-item-sub">
                              {st.ciudad} · {st.direccion} ({st.lat.toFixed(4)}, {st.lng.toFixed(4)}) · Tramo:{" "}
                              {st.leg_distance_km} km · Estado: {st.status_label}
                            </div>
                          </div>
                          <span className={`cap-badge ${urgencyBadgeClass(st.level)}`}>
                            IV {st.vulnerability_score}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </>
          )}

          {/* PROPUESTAS HITL */}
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
