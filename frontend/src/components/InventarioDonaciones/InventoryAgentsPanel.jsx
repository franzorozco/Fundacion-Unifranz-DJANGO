import React, { useCallback, useEffect, useState } from "react";
import {
  Bot,
  X,
  Scale,
  ShieldAlert,
  Route,
  AlertTriangle,
  Check,
  Loader2,
  MapPin,
  RefreshCw,
  UserCheck,
  Send,
  Package,
} from "lucide-react";
import {
  getInventoryTriage,
  getInventoryMatches,
  proposeInventoryDistribution,
  getInventoryDeliveryRoute,
  proposeRouteDispatch,
  getInventoryDeficits,
  runInventoryDeficitsScan,
  proposeDeficitCollectionTask,
  getInventoryArbitration,
  proposeInventoryArbitration,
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

export default function InventoryAgentsPanel({
  isOpen,
  initialTab = "arbitrate",
  focusDonationId = null,
  onClose,
  onInventoryUpdated,
}) {
  const [tab, setTab] = useState(initialTab);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [arbitration, setArbitration] = useState(null);
  const [triage, setTriage] = useState(null);
  const [matches, setMatches] = useState(null);
  const [routeData, setRouteData] = useState(null);
  const [deficits, setDeficits] = useState(null);
  const [proposals, setProposals] = useState([]);

  const [routeCity, setRouteCity] = useState("");
  const [stagnantDays, setStagnantDays] = useState(7);

  useEffect(() => {
    if (isOpen && initialTab) {
      setTab(initialTab);
    }
  }, [isOpen, initialTab]);

  const loadTab = useCallback(
    async (targetTab) => {
      if (!isOpen) return;
      setLoading(true);
      setError("");
      try {
        if (targetTab === "arbitrate") {
          const data = await getInventoryArbitration(15);
          setArbitration(data);
        } else if (targetTab === "triage") {
          const [triageRes, matchesRes] = await Promise.all([
            getInventoryTriage(15, "open"),
            getInventoryMatches(focusDonationId || null, 12),
          ]);
          setTriage(triageRes);
          setMatches(matchesRes);
        } else if (targetTab === "route") {
          const data = await getInventoryDeliveryRoute({ city: routeCity.trim(), maxStops: 8 });
          setRouteData(data);
        } else if (targetTab === "deficits") {
          const data = await getInventoryDeficits(stagnantDays);
          setDeficits(data);
        }
      } catch (err) {
        setError(err?.response?.data?.error || "No se pudo consultar al agente logístico.");
      } finally {
        setLoading(false);
      }
    },
    [isOpen, focusDonationId, routeCity, stagnantDays]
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
      if (action === "confirm" && onInventoryUpdated) {
        onInventoryUpdated();
      }
    } catch (err) {
      setError(err?.response?.data?.error || "Error procesando la confirmación HITL.");
    } finally {
      setBusyId(null);
    }
  };

  const handleProposeArbitration = async (decision, targetType, targetId) => {
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const res = await proposeInventoryArbitration({
        donation_id: decision.donation_id,
        target_type: targetType,
        target_id: targetId,
        reason: decision.rationale,
      });
      appendProposals(res?.proposals || []);
      setNotice(`Propuesta HITL generada para Donación #${decision.donation_id}. Aprueba abajo para ejecutar.`);
    } catch (err) {
      setError(err?.response?.data?.error || "No se pudo crear la propuesta del árbitro.");
    } finally {
      setLoading(false);
    }
  };

  const handleProposeMatch = async (m) => {
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const res = await proposeInventoryDistribution({
        donation_id: m.donation_id,
        help_request_id: m.help_request_id,
        mark_completed: true,
        reason: (m.reasons || []).join(" "),
      });
      appendProposals(res?.proposals || []);
      setNotice(`Propuesta HITL creada: Donación #${m.donation_id} -> Solicitud #${m.help_request_id}.`);
    } catch (err) {
      setError(err?.response?.data?.error || "No se pudo generar la propuesta de entrega.");
    } finally {
      setLoading(false);
    }
  };

  const handleProposeRouteDispatch = async () => {
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const res = await proposeRouteDispatch({
        city: routeCity.trim(),
        max_stops: 8,
      });
      appendProposals(res?.proposals || []);
      setNotice("Propuesta HITL de despacho de ruta enviada para confirmación.");
    } catch (err) {
      setError(err?.response?.data?.error || "No se pudo proponer el despacho de ruta.");
    } finally {
      setLoading(false);
    }
  };

  const handleRunScan = async () => {
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const res = await runInventoryDeficitsScan();
      setNotice(`Escáner proactivo completado: ${res.new_alerts_created || 0} alerta(s) nueva(s) generada(s).`);
      await loadTab("deficits");
    } catch (err) {
      setError("No se pudo ejecutar el escáner proactivo.");
    } finally {
      setLoading(false);
    }
  };

  const handleProposeDeficitTask = async (def) => {
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const res = await proposeDeficitCollectionTask({
        item_name: def.item_name,
        deficit_quantity: def.deficit_quantity,
      });
      appendProposals(res?.proposals || []);
      setNotice(`Propuesta HITL de tarea de acopio creada para '${def.item_name}'.`);
    } catch (err) {
      setError("No se pudo crear la propuesta de tarea de acopio.");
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
            Centro Multi-Agente de Inventario y Entregas
          </h3>
          <button className="cap-close-btn" onClick={onClose} title="Cerrar">
            <X size={16} />
          </button>
        </div>

        <div className="cap-tabs">
          <button
            className={`cap-tab ${tab === "arbitrate" ? "active" : ""}`}
            onClick={() => setTab("arbitrate")}
          >
            <Scale size={14} /> Árbitro Destino
          </button>
          <button
            className={`cap-tab ${tab === "triage" ? "active" : ""}`}
            onClick={() => setTab("triage")}
          >
            <ShieldAlert size={14} /> Triaje &amp; Emparejamiento
          </button>
          <button
            className={`cap-tab ${tab === "route" ? "active" : ""}`}
            onClick={() => setTab("route")}
          >
            <Route size={14} /> Ruta Óptima GPS (2-opt)
          </button>
          <button
            className={`cap-tab ${tab === "deficits" ? "active" : ""}`}
            onClick={() => setTab("deficits")}
          >
            <AlertTriangle size={14} /> Déficits &amp; Estancados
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
              <Loader2 size={16} className="spin" /> Calculando decisiones multi-agente...
            </div>
          )}

          {/* TAB 1: ARBITRO MULTI-AGENTE */}
          {!loading && tab === "arbitrate" && arbitration && (
            <>
              <div className="cap-kpi-grid">
                <div className="cap-kpi">
                  <span>Donaciones Analizadas</span>
                  <strong>{arbitration.count || 0}</strong>
                </div>
                <div className="cap-kpi">
                  <span>Priorizar Solicitante</span>
                  <strong>
                    {(arbitration.decisions || []).filter((d) => d.recommended_destination === "help_request").length}
                  </strong>
                </div>
                <div className="cap-kpi">
                  <span>Priorizar Campaña</span>
                  <strong>
                    {(arbitration.decisions || []).filter((d) => d.recommended_destination === "campaign").length}
                  </strong>
                </div>
              </div>

              {(arbitration.decisions || []).length === 0 ? (
                <div className="cap-empty">No hay donaciones activas en inventario para arbitrar.</div>
              ) : (
                (arbitration.decisions || []).map((d) => (
                  <div key={d.donation_id} className="cap-card">
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", marginBottom: 6 }}>
                      <h4>
                        <Package size={15} color="#0d9488" /> Donación #{d.donation_id} ({d.donor_username})
                      </h4>
                      <span
                        className={`cap-badge ${
                          d.recommended_destination === "help_request"
                            ? "high"
                            : d.recommended_destination === "campaign"
                            ? "ok"
                            : "inactive"
                        }`}
                      >
                        {d.recommended_label}
                      </span>
                    </div>
                    <div className="cap-item-sub" style={{ marginBottom: 8 }}>
                      <strong>Contenido:</strong>{" "}
                      {d.items?.length ? d.items.join(", ") : `Aporte monetario $${Number(d.money_amount || 0).toFixed(2)}`}
                      <br />
                      <strong>Decisión del Árbitro:</strong> {d.rationale}
                    </div>

                    <div className="cap-actions-inline">
                      {d.aid_request_bid && (
                        <button
                          className="cap-btn primary"
                          onClick={() =>
                            handleProposeArbitration(d, "help_request", d.aid_request_bid.help_request_id)
                          }
                        >
                          <Send size={13} />
                          Entregar a Solicitante #{d.aid_request_bid.help_request_id} ({d.aid_request_bid.score} pts)
                        </button>
                      )}
                      {d.campaign_bid && (
                        <button
                          className="cap-btn ghost"
                          onClick={() =>
                            handleProposeArbitration(d, "campaign", d.campaign_bid.campaign_id)
                          }
                        >
                          Asignar a Campaña ({d.campaign_bid.score} pts)
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </>
          )}

          {/* TAB 2: TRIAJE Y EMPAREJAMIENTO */}
          {!loading && tab === "triage" && (
            <>
              {triage && (
                <div className="cap-card">
                  <h4>
                    <ShieldAlert size={15} color="#dc2626" /> Ranking de Vulnerabilidad y SLA ({triage.count || 0} solicitudes)
                  </h4>
                  {(triage.requests || []).length === 0 ? (
                    <div className="cap-empty">No hay solicitudes de ayuda abiertas.</div>
                  ) : (
                    (triage.requests || []).slice(0, 8).map((r) => (
                      <div key={r.help_request_id} className="cap-item-row">
                        <div className="cap-item-main">
                          <div className="cap-item-title">
                            #{r.help_request_id} · {r.title} ({r.contact_name} · {r.ciudad})
                          </div>
                          <div className="cap-item-sub">
                            Urgencia: <strong>{r.urgency_level}</strong> · Espera: {r.wait_hours}h · Hogar: {r.household_size} pers.
                            {r.vulnerable_groups?.length > 0 && ` · Grupos: ${r.vulnerable_groups.join(", ")}`}
                            {r.items_needed?.length > 0 && (
                              <>
                                <br />
                                Pide: {r.items_needed.map((i) => `${i.item_name} (x${i.quantity})`).join(", ")}
                              </>
                            )}
                          </div>
                        </div>
                        <span className={`cap-badge ${urgencyBadgeClass(r.urgency_level)}`}>
                          IV {r.vulnerability_score}/100
                        </span>
                      </div>
                    ))
                  )}
                </div>
              )}

              {matches && (
                <div className="cap-card">
                  <h4>
                    <Package size={15} color="#0d9488" /> Emparejamiento Óptimo Stock ↔ Solicitantes ({matches.matches?.length || 0})
                  </h4>
                  {matches.conflict_resolutions?.length > 0 && (
                    <div className="cap-item-sub" style={{ marginBottom: 10, color: "#b45309", background: "#fffbeb", padding: "8px 10px", borderRadius: 8 }}>
                      <strong>Resolución de Conflictos de Escasez ({matches.conflict_resolutions.length}):</strong>{" "}
                      {matches.conflict_resolutions[0].resolution_note}
                    </div>
                  )}
                  {(matches.matches || []).length === 0 ? (
                    <div className="cap-empty">No se encontraron emparejamientos compatibles entre inventario y solicitudes.</div>
                  ) : (
                    (matches.matches || []).slice(0, 8).map((m, idx) => (
                      <div key={`${m.donation_id}-${m.help_request_id}-${idx}`} className="cap-item-row">
                        <div className="cap-item-main">
                          <div className="cap-item-title">
                            Donación #{m.donation_id} → Solicitud #{m.help_request_id} ({m.contact_name})
                          </div>
                          <div className="cap-item-sub">
                            Score: <strong>{m.match_score}/100</strong> (IV {m.vulnerability_score}, Cobertura {m.coverage_pct}%)
                            <br />
                            {(m.reasons || []).join(" ")}
                          </div>
                        </div>
                        <button className="cap-btn primary" onClick={() => handleProposeMatch(m)}>
                          <Send size={13} /> Proponer Entrega
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}
            </>
          )}

          {/* TAB 3: RUTA OPTIMA GPS */}
          {!loading && tab === "route" && (
            <>
              <div className="cap-prompt-row">
                <input
                  placeholder="Filtrar por ciudad (ej. Cochabamba, La Paz)..."
                  value={routeCity}
                  onChange={(e) => setRouteCity(e.target.value)}
                />
                <button className="cap-btn primary" onClick={() => loadTab("route")}>
                  <RefreshCw size={13} /> Recalcular 2-opt
                </button>
                {routeData?.ordered_stops?.length > 0 && routeData?.recommended_volunteer && (
                  <button className="cap-btn ai" onClick={handleProposeRouteDispatch}>
                    <Send size={13} /> Despachar a Voluntario
                  </button>
                )}
              </div>

              {routeData && (
                <>
                  <div className="cap-kpi-grid">
                    <div className="cap-kpi">
                      <span>Paradas Ruta</span>
                      <strong>{routeData.ordered_stops?.length || 0}</strong>
                    </div>
                    <div className="cap-kpi">
                      <span>Distancia Óptima</span>
                      <strong>{routeData.total_distance_km || 0} km</strong>
                    </div>
                    <div className="cap-kpi">
                      <span>Ahorro 2-opt</span>
                      <strong>
                        {routeData.distance_saved_km || 0} km ({routeData.savings_pct || 0}%)
                      </strong>
                    </div>
                    <div className="cap-kpi">
                      <span>Tiempo Est.</span>
                      <strong>{routeData.estimated_duration_min || 0} min</strong>
                    </div>
                  </div>

                  {routeData.recommended_volunteer && (
                    <div className="cap-item-row" style={{ background: "#f0fdfa", borderColor: "#99f6e4" }}>
                      <div className="cap-item-main">
                        <div className="cap-item-title">
                          <UserCheck size={14} style={{ verticalAlign: "middle", marginRight: 5 }} />
                          Voluntario Recomendado: {routeData.recommended_volunteer.full_name}
                        </div>
                        <div className="cap-item-sub">
                          {routeData.recommended_volunteer.email} · {routeData.recommended_volunteer.city || "Ciudad no registrada"} · Score:{" "}
                          <strong>{routeData.recommended_volunteer.score}/100</strong>
                        </div>
                      </div>
                      <span className="cap-badge ok">Mejor Match</span>
                    </div>
                  )}

                  {(routeData.ordered_stops || []).length === 0 ? (
                    <div className="cap-empty">
                      {routeData.message || "No hay solicitudes abiertas con coordenadas GPS válidas para trazar ruta."}
                    </div>
                  ) : (
                    <div className="cap-card">
                      <h4>
                        <MapPin size={15} color="#0d9488" /> Secuencia Óptima de Entregas
                      </h4>
                      {(routeData.ordered_stops || []).map((s) => (
                        <div key={s.help_request_id} className="cap-item-row">
                          <div className="cap-item-main">
                            <div className="cap-item-title">
                              Parada #{s.stop_number} · Solicitud #{s.help_request_id} — {s.contact_name}
                            </div>
                            <div className="cap-item-sub">
                              {s.ciudad} · {s.direccion} ({s.lat.toFixed(4)}, {s.lng.toFixed(4)}) · Tramo: {s.leg_distance_km} km
                              {s.items?.length > 0 && ` · Artículos: ${s.items.join(", ")}`}
                            </div>
                          </div>
                          <span className={`cap-badge ${urgencyBadgeClass(s.urgency_level)}`}>
                            IV {s.vulnerability_score}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </>
          )}

          {/* TAB 4: DEFICITS Y STOCK ESTANCADO */}
          {!loading && tab === "deficits" && (
            <>
              <div className="cap-prompt-row" style={{ justifyContent: "space-between", alignItems: "center" }}>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <label style={{ fontSize: "0.82rem", fontWeight: 700, color: "#475569" }}>
                    Umbral estancado (días):
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    style={{ width: 80, minWidth: 80 }}
                    value={stagnantDays}
                    onChange={(e) => setStagnantDays(Math.max(1, Number(e.target.value) || 7))}
                  />
                  <button className="cap-btn ghost" onClick={() => loadTab("deficits")}>
                    <RefreshCw size={13} /> Actualizar
                  </button>
                </div>
                <button className="cap-btn primary" onClick={handleRunScan}>
                  <AlertTriangle size={13} /> Ejecutar Escáner Proactivo
                </button>
              </div>

              {deficits && (
                <>
                  <div className="cap-card">
                    <h4>
                      <AlertTriangle size={15} color="#d97706" /> Brechas de Artículos Solicitados vs Inventario ({deficits.deficits_count || 0})
                    </h4>
                    {(deficits.deficits || []).length === 0 ? (
                      <div className="cap-empty">El inventario actual cubre la demanda registrada de las solicitudes abiertas.</div>
                    ) : (
                      (deficits.deficits || []).map((df, i) => (
                        <div key={`${df.normalized_key}-${i}`} className="cap-item-row">
                          <div className="cap-item-main">
                            <div className="cap-item-title">{df.item_name}</div>
                            <div className="cap-item-sub">
                              Demanda: <strong>{df.demand_quantity}</strong> · Stock disponible: <strong>{df.inventory_quantity}</strong> · Faltante:{" "}
                              <strong style={{ color: "#b91c1c" }}>{df.deficit_quantity}</strong> ({df.open_requests_count} solicitud/es)
                            </div>
                          </div>
                          <button className="cap-btn primary" onClick={() => handleProposeDeficitTask(df)}>
                            Proponer Acopio
                          </button>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="cap-card">
                    <h4>
                      <Package size={15} color="#7c3aed" /> Donaciones Estancadas en Almacén ({deficits.stagnant_count || 0})
                    </h4>
                    {(deficits.stagnant_donations || []).length === 0 ? (
                      <div className="cap-empty">No hay donaciones retenidas más allá del umbral configurado.</div>
                    ) : (
                      (deficits.stagnant_donations || []).map((st) => (
                        <div key={st.donation_id} className="cap-item-row">
                          <div className="cap-item-main">
                            <div className="cap-item-title">
                              Donación #{st.donation_id} ({st.donor_username})
                            </div>
                            <div className="cap-item-sub">
                              {st.items?.length ? st.items.join(", ") : `Monetario $${Number(st.money_amount || 0).toFixed(2)}`}
                            </div>
                          </div>
                          <span className="cap-badge high">{st.days_in_warehouse} días sin despacho</span>
                        </div>
                      ))
                    )}
                  </div>
                </>
              )}
            </>
          )}

          {/* BANDEJA HITL DE PROPUESTAS GENERADAS */}
          {proposals.length > 0 && (
            <div className="cap-card">
              <h4>Acciones Pendientes de Aprobación Humana (HITL)</h4>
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
