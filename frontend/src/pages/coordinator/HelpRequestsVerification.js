import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  HandHelping,
  UserCheck,
  Clock,
  CheckCircle2,
  XCircle,
  ClipboardList,
  Users,
  ArrowRight,
  Search,
  Bot,
  Route,
  AlertTriangle,
  Download,
  MapPin,
  ShieldAlert,
  Check,
  Ban,
} from "lucide-react";
import Sidebar from "../../components/Sidebar";
import helpRequestService from "../../services/helpRequestService";
import {
  getInventoryTriage,
  getHelpRequestRisks,
  getHelpRequestVerifiersRecommendation,
} from "../../services/agentService";
import api, { API_URL } from "../../services/api";
import { toast, Toaster } from "react-hot-toast";
import HelpRequestAgentsPanel from "./HelpRequestAgentsPanel";
import "./HelpRequestsVerification.css";

const VULN_LABELS = {
  children: "Niños",
  elderly: "Adultos mayores",
  disabled: "Discapacidad",
  chronically_ill: "Enf. crónica",
};

function HelpRequestsVerification() {
  const navigate = useNavigate();
  const [requests, setRequests] = useState([]);
  const [supervisors, setSupervisors] = useState([]);
  const [loading, setLoading] = useState(true);

  // Filtros y ordenamiento
  const [filter, setFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [cityFilter, setCityFilter] = useState("");
  const [sortBy, setSortBy] = useState("ai_priority");

  // Inteligencia Artificial (Triaje, Riesgos y Despacho de Verificadores)
  const [triageByReq, setTriageByReq] = useState({});
  const [risksSummary, setRisksSummary] = useState({ duplicates: 0, sla: 0 });
  const [agentsPanelOpen, setAgentsPanelOpen] = useState(false);
  const [agentsPanelTab, setAgentsPanelTab] = useState("triage");
  const [agentsFocusReqId, setAgentsFocusReqId] = useState(null);

  // Modal asignación supervisores
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [selectedSupervisors, setSelectedSupervisors] = useState([]);
  const [verifierScores, setVerifierScores] = useState({});
  const [assigning, setAssigning] = useState(false);

  const loadRequests = useCallback(async () => {
    setLoading(true);
    try {
      const data = await helpRequestService.getAllRequests();
      setRequests(Array.isArray(data) ? data : data?.results || []);
    } catch (err) {
      console.error(err);
      toast.error("Error al cargar las solicitudes de ayuda");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadAiInsights = useCallback(async () => {
    try {
      const [triageRes, risksRes] = await Promise.all([
        getInventoryTriage(100, "open"),
        getHelpRequestRisks(30, 25),
      ]);
      const map = {};
      (triageRes?.requests || []).forEach((r) => {
        map[r.help_request_id] = r;
      });
      setTriageByReq(map);
      setRisksSummary({
        duplicates: risksRes?.duplicates_count || 0,
        sla: risksRes?.sla_breaches_count || 0,
      });
    } catch {
      // No bloquear vista operativa si el usuario no tiene permiso de IA
    }
  }, []);

  const loadSupervisors = useCallback(async () => {
    try {
      const res = await api.get("/users/?permission=verify_help_request");
      setSupervisors(res.data || []);
    } catch (err) {
      console.error(err);
    }
  }, []);

  const reloadAll = useCallback(() => {
    loadRequests();
    loadAiInsights();
  }, [loadRequests, loadAiInsights]);

  useEffect(() => {
    let perms = [];
    try {
      perms = JSON.parse(localStorage.getItem("userPermissions") || "[]");
    } catch {
      perms = [];
    }
    if (!perms.includes("manage_help_requests")) {
      toast.error("No tienes permisos para ver esta sección");
      navigate("/profile");
      return;
    }

    reloadAll();
    loadSupervisors();
  }, [navigate, reloadAll, loadSupervisors]);

  const openAgentsPanel = (tab = "triage", reqId = null) => {
    setAgentsFocusReqId(reqId);
    setAgentsPanelTab(tab);
    setAgentsPanelOpen(true);
  };

  const openAssignModal = async (request) => {
    setSelectedRequest(request);
    setSelectedSupervisors(
      (request.verification_assignments || [])
        .filter((a) => a.status === "pending")
        .map((a) => a.verifier)
    );
    setVerifierScores({});
    setShowAssignModal(true);
    try {
      const rec = await getHelpRequestVerifiersRecommendation(request.id, 20);
      const map = {};
      (rec?.recommended || []).forEach((s) => {
        map[s.verifier_id] = s;
      });
      setVerifierScores(map);
    } catch {
      // Silencioso si no tiene permiso IA
    }
  };

  const handleSupervisorToggle = (id) => {
    setSelectedSupervisors((prev) =>
      prev.includes(id) ? prev.filter((vId) => vId !== id) : [...prev, id]
    );
  };

  const handleAssign = async () => {
    if (selectedSupervisors.length === 0) {
      toast.error("Por favor selecciona al menos un supervisor");
      return;
    }

    setAssigning(true);
    try {
      await helpRequestService.assignVerifiers(selectedRequest.id, selectedSupervisors);
      toast.success("Supervisores asignados y notificados");
      setShowAssignModal(false);
      reloadAll();
    } catch (err) {
      console.error(err);
      toast.error("Error al asignar supervisores");
    } finally {
      setAssigning(false);
    }
  };

  const handleQuickStatusChange = async (req, newStatus, label) => {
    try {
      await helpRequestService.setStatus(req.id, newStatus, `Actualizado por coordinación a '${label}'.`);
      toast.success(`Solicitud #${req.id} marcada como ${label}`);
      reloadAll();
    } catch (err) {
      toast.error(err?.response?.data?.error || "No se pudo cambiar el estado.");
    }
  };

  const handlePromote = (type, req) => {
    const promotionData = {
      title: `Ayuda: ${req.title}`,
      description: req.description,
      ciudad: req.ciudad,
      direccion: req.direccion,
      lat: req.lat,
      lng: req.lng,
      items: req.items || [],
      request_id: req.id,
    };

    if (type === "campaign") {
      navigate("/campaigns", { state: promotionData });
    } else if (type === "task") {
      navigate("/Tasks", { state: promotionData });
    }
  };

  const handleExportCSV = () => {
    const rows = [
      ["ID", "Titulo", "Tipo", "Estado", "Indice Vulnerabilidad", "Ciudad", "Direccion", "Contacto", "Telefono", "Items", "Fecha"],
      ...filteredRequests.map((r) => [
        r.id,
        r.title,
        r.request_type_display,
        r.status_display,
        triageByReq[r.id]?.vulnerability_score ?? "-",
        r.ciudad,
        r.direccion,
        r.contact_name,
        r.contact_phone,
        (r.items || []).map((i) => `${i.item_name} x${i.quantity}`).join("; "),
        new Date(r.created_at).toLocaleDateString(),
      ]),
    ];
    const csv = rows
      .map((row) => row.map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `solicitudes_ayuda_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const cities = useMemo(() => {
    return Array.from(new Set(requests.map((r) => (r.ciudad || "").trim()).filter(Boolean))).sort();
  }, [requests]);

  const counts = useMemo(() => {
    return {
      all: requests.length,
      pending: requests.filter((r) => r.status === "pending").length,
      assigned: requests.filter((r) => r.status === "assigned").length,
      verified: requests.filter((r) => r.status === "verified").length,
      completed: requests.filter((r) => r.status === "completed").length,
      rejected: requests.filter((r) => r.status === "rejected").length,
      critical: Object.values(triageByReq).filter((t) => t.vulnerability_score >= 65).length,
    };
  }, [requests, triageByReq]);

  const filteredRequests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = requests.filter((r) => {
      if (filter !== "all" && r.status !== filter) return false;
      if (cityFilter && (r.ciudad || "").trim() !== cityFilter) return false;
      if (q) {
        const hay = [
          r.title,
          r.description,
          r.contact_name,
          r.ciudad,
          r.user_details?.username,
          ...(r.items || []).map((i) => i.item_name),
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...list];
    if (sortBy === "ai_priority") {
      sorted.sort((a, b) => {
        const sa = triageByReq[a.id]?.vulnerability_score ?? -1;
        const sb = triageByReq[b.id]?.vulnerability_score ?? -1;
        if (sb !== sa) return sb - sa;
        return new Date(b.created_at) - new Date(a.created_at);
      });
    } else if (sortBy === "oldest") {
      sorted.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
    } else {
      sorted.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    }
    return sorted;
  }, [requests, filter, cityFilter, searchQuery, sortBy, triageByReq]);

  const sortedSupervisors = useMemo(() => {
    return [...supervisors].sort((a, b) => {
      const sa = verifierScores[a.id]?.match_score ?? 0;
      const sb = verifierScores[b.id]?.match_score ?? 0;
      return sb - sa;
    });
  }, [supervisors, verifierScores]);

  const totalAlerts = risksSummary.duplicates + risksSummary.sla;

  return (
    <div className="layout hr-admin-layout">
      <Sidebar />
      <Toaster position="top-right" />

      <div className="hr-admin-content">
        {/* HEADER */}
        <header className="verification-admin-header">
          <div className="header-title">
            <div className="header-icon-pill">
              <HandHelping size={22} />
            </div>
            <div>
              <h1>Solicitudes de Ayuda y Verificación</h1>
              <p>Triaje inteligente por vulnerabilidad, despacho balanceado de supervisores y seguimiento en terreno</p>
            </div>
          </div>

          <div className="hr-header-actions">
            <button className="hr-action-btn primary" onClick={() => openAgentsPanel("triage")}>
              <Bot size={15} /> Agentes IA
            </button>
            <button className="hr-action-btn" onClick={() => openAgentsPanel("route")}>
              <Route size={15} /> Ruta Campo (2-opt)
            </button>
            <button
              className={`hr-action-btn ${totalAlerts > 0 ? "warn" : ""}`}
              onClick={() => openAgentsPanel("risks")}
            >
              <AlertTriangle size={15} /> Riesgos{totalAlerts > 0 ? ` (${totalAlerts})` : ""}
            </button>
            <button className="hr-action-btn" onClick={handleExportCSV}>
              <Download size={15} /> CSV
            </button>
          </div>
        </header>

        {/* KPI STRIP */}
        <div className="hr-kpi-grid">
          <div className="hr-kpi-card">
            <span>Total Casos</span>
            <strong>{counts.all}</strong>
          </div>
          <div className="hr-kpi-card warn">
            <span>Pendientes Asignación</span>
            <strong>{counts.pending}</strong>
          </div>
          <div className="hr-kpi-card danger">
            <span>Prioridad Crítica IA</span>
            <strong>{counts.critical}</strong>
          </div>
          <div className="hr-kpi-card ok">
            <span>Verificadas Listas</span>
            <strong>{counts.verified}</strong>
          </div>
          <div className="hr-kpi-card purple">
            <span>Atendidas</span>
            <strong>{counts.completed}</strong>
          </div>
        </div>

        {/* FILTERS + SEARCH TOOLBAR */}
        <div className="hr-toolbar">
          <div className="filters-bar">
            <button className={`filter-btn ${filter === "all" ? "active" : ""}`} onClick={() => setFilter("all")}>
              Todas ({counts.all})
            </button>
            <button className={`filter-btn ${filter === "pending" ? "active" : ""}`} onClick={() => setFilter("pending")}>
              Pendientes ({counts.pending})
            </button>
            <button className={`filter-btn ${filter === "assigned" ? "active" : ""}`} onClick={() => setFilter("assigned")}>
              Asignadas ({counts.assigned})
            </button>
            <button className={`filter-btn ${filter === "verified" ? "active" : ""}`} onClick={() => setFilter("verified")}>
              Verificadas ({counts.verified})
            </button>
            <button className={`filter-btn ${filter === "completed" ? "active" : ""}`} onClick={() => setFilter("completed")}>
              Atendidas ({counts.completed})
            </button>
            <button className={`filter-btn ${filter === "rejected" ? "active" : ""}`} onClick={() => setFilter("rejected")}>
              Rechazadas ({counts.rejected})
            </button>
          </div>

          <div className="hr-search-row">
            <div className="hr-search-input">
              <Search size={15} />
              <input
                placeholder="Buscar título, solicitante, contacto o ítem..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            <select value={cityFilter} onChange={(e) => setCityFilter(e.target.value)}>
              <option value="">Todas las ciudades</option>
              {cities.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>

            <select value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
              <option value="ai_priority">Ordenar: Prioridad IA (IV)</option>
              <option value="recent">Más recientes primero</option>
              <option value="oldest">Más antiguas (SLA)</option>
            </select>
          </div>
        </div>

        {loading ? (
          <div className="loading-state">
            <Clock className="spinner" size={32} />
            <p>Cargando solicitudes...</p>
          </div>
        ) : filteredRequests.length === 0 ? (
          <div className="empty-state">
            <ClipboardList size={38} />
            <p>No se encontraron solicitudes con este filtro.</p>
          </div>
        ) : (
          <div className="requests-list">
            {filteredRequests.map((req) => {
              const triageInfo = triageByReq[req.id];
              const rep = req.verification_report;
              return (
                <div key={req.id} className="request-admin-card">
                  <div className="card-top">
                    <div className="card-meta">
                      <span className="req-id-pill">#{req.id}</span>
                      <span className="type-badge">{req.request_type_display}</span>
                      <span className={`status-badge status-${req.status}`}>{req.status_display}</span>
                      {triageInfo && (
                        <span className={`vuln-badge vuln-${triageInfo.level}`} title="Índice de Vulnerabilidad IA">
                          <ShieldAlert size={11} /> IV {triageInfo.vulnerability_score}/100
                        </span>
                      )}
                    </div>
                    <span className="date-span">
                      {new Date(req.created_at).toLocaleDateString()}
                      {triageInfo ? ` · ${triageInfo.wait_hours}h` : ""}
                    </span>
                  </div>

                  <div className="card-content">
                    <h2>{req.title}</h2>
                    <p className="desc">{req.description}</p>

                    <div className="details-box">
                      <span><strong>Solicitante:</strong> {req.user_details?.username || "N/A"}</span>
                      <span><strong>Contacto:</strong> {req.contact_name} ({req.contact_phone})</span>
                      <span>
                        <strong>Ubicación:</strong> {req.ciudad}, {req.direccion}
                        {req.lat && req.lng && (
                          <a
                            href={`https://www.google.com/maps?q=${req.lat},${req.lng}`}
                            target="_blank"
                            rel="noreferrer"
                            className="hr-map-link"
                          >
                            <MapPin size={11} /> GPS
                          </a>
                        )}
                      </span>
                    </div>

                    {req.items && req.items.length > 0 && (
                      <div className="items-chips">
                        {req.items.map((item) => (
                          <span key={item.id} className="item-chip">
                            {item.item_name} (x{item.quantity} {item.unit || "uds"})
                          </span>
                        ))}
                      </div>
                    )}

                    {req.verification_assignments && req.verification_assignments.length > 0 && (
                      <div className="verifier-list-box">
                        <span className="mini-label">Supervisores:</span>
                        <div className="verifier-tags">
                          {req.verification_assignments.map((a) => (
                            <span key={a.id} className={`verifier-tag ${a.status}`}>
                              <Users size={11} /> {a.verifier_details?.username}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {rep && (
                      <div className="report-box">
                        <div className="report-box-head">
                          <h3><CheckCircle2 size={14} /> Reporte de Verificación ({rep.verifier_details?.username})</h3>
                          <span className={`recommendation ${rep.recommendation}`}>
                            {rep.recommendation === "approve"
                              ? "Aprobar"
                              : rep.recommendation === "reject"
                              ? "Rechazar"
                              : "Ajustar"}
                          </span>
                        </div>

                        <div className="report-meta-chips">
                          {rep.urgency_level_display && (
                            <span className="report-chip">Urgencia: <strong>{rep.urgency_level_display}</strong></span>
                          )}
                          {rep.household_size && (
                            <span className="report-chip">Hogar: <strong>{rep.household_size} pers.</strong></span>
                          )}
                          {rep.estimated_donation_value && (
                            <span className="report-chip">Valor est.: <strong>${rep.estimated_donation_value}</strong></span>
                          )}
                          {rep.vulnerable_groups?.length > 0 && (
                            <span className="report-chip">
                              Vulnerables: <strong>{rep.vulnerable_groups.map((g) => VULN_LABELS[g] || g).join(", ")}</strong>
                            </span>
                          )}
                        </div>

                        <p><strong>Recibe:</strong> {rep.who_receives} · <strong>Sitio:</strong> {rep.where_is_it}</p>
                        <p><strong>Justificación:</strong> {rep.why_donate}</p>
                        {rep.living_conditions && <p><strong>Condiciones:</strong> {rep.living_conditions}</p>}
                        {rep.notes && <p><strong>Notas:</strong> {rep.notes}</p>}

                        {rep.photos && rep.photos.length > 0 && (
                          <div className="report-photos">
                            {rep.photos.map((p) => (
                              <img key={p.id} src={`${API_URL}${p.image}`} alt="respaldo" />
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="card-actions">
                    {(req.status === "pending" || req.status === "assigned") && (
                      <>
                        <button
                          className={`btn-assign ${req.status === "assigned" ? "outline" : ""}`}
                          onClick={() => openAssignModal(req)}
                        >
                          <UserCheck size={14} /> {req.status === "assigned" ? "Re-asignar" : "Asignar"}
                        </button>
                        <button
                          className="hr-action-btn"
                          onClick={() => openAgentsPanel("verifiers", req.id)}
                          title="Recomendar mejor verificador con IA"
                        >
                          <Bot size={14} /> Verificador IA
                        </button>
                        <button
                          className="hr-action-btn ok"
                          onClick={() => handleQuickStatusChange(req, "verified", "Verificada")}
                        >
                          <Check size={14} /> Verificar
                        </button>
                        <button
                          className="hr-action-btn danger"
                          onClick={() => handleQuickStatusChange(req, "rejected", "Rechazada")}
                        >
                          <Ban size={14} /> Rechazar
                        </button>
                      </>
                    )}

                    {req.status === "verified" && (
                      <button
                        className="hr-action-btn ok"
                        onClick={() => handleQuickStatusChange(req, "completed", "Atendida")}
                      >
                        <CheckCircle2 size={14} /> Marcar Atendida
                      </button>
                    )}

                    {(req.status === "verified" || req.status === "completed") && (
                      <div className="promote-actions">
                        <button className="btn-promote" onClick={() => handlePromote("campaign", req)}>
                          Campaña <ArrowRight size={13} />
                        </button>
                        <button className="btn-promote secondary" onClick={() => handlePromote("task", req)}>
                          Tarea <ArrowRight size={13} />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ASSIGN SUPERVISORS MODAL CON SCORING IA */}
      {showAssignModal && (
        <div className="modal-overlay">
          <div className="modal-content-assign">
            <header className="modal-header">
              <h2>Asignar Supervisores</h2>
              <button className="close-modal-btn" onClick={() => setShowAssignModal(false)}>
                <XCircle size={18} />
              </button>
            </header>

            <p className="modal-subtitle">
              Caso #{selectedRequest?.id}: <strong>{selectedRequest?.title}</strong> ({selectedRequest?.ciudad})
            </p>

            <div className="supervisors-checklist">
              {sortedSupervisors.length === 0 ? (
                <p className="no-verifiers-msg">No hay usuarios registrados con el rol de Supervisor.</p>
              ) : (
                sortedSupervisors.map((sv) => {
                  const aiRec = verifierScores[sv.id];
                  return (
                    <label
                      key={sv.id}
                      className={`supervisor-item-label ${selectedSupervisors.includes(sv.id) ? "checked" : ""}`}
                    >
                      <input
                        type="checkbox"
                        checked={selectedSupervisors.includes(sv.id)}
                        onChange={() => handleSupervisorToggle(sv.id)}
                      />
                      <div className="supervisor-info" style={{ flex: 1 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                          <strong>{sv.first_name || sv.username} {sv.last_name}</strong>
                          {aiRec && (
                            <span className={`vuln-badge ${aiRec.match_score >= 70 ? "vuln-low" : "vuln-medium"}`}>
                              IA {aiRec.match_score}/100 · {aiRec.pending_assignments} pend.
                            </span>
                          )}
                        </div>
                        <span>{sv.email}{aiRec?.ciudad ? ` · ${aiRec.ciudad}` : ""}</span>
                      </div>
                    </label>
                  );
                })
              )}
            </div>

            <div className="modal-footer">
              <button className="btn-modal-cancel" onClick={() => setShowAssignModal(false)}>Cancelar</button>
              <button
                className="btn-modal-submit"
                onClick={handleAssign}
                disabled={assigning || supervisors.length === 0}
              >
                {assigning ? "Guardando..." : "Confirmar Asignación"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PANEL MULTI-AGENTE DE SOLICITUDES Y VERIFICACIÓN */}
      <HelpRequestAgentsPanel
        isOpen={agentsPanelOpen}
        initialTab={agentsPanelTab}
        focusRequestId={agentsFocusReqId}
        requests={requests}
        onClose={() => setAgentsPanelOpen(false)}
        onRequestsUpdated={reloadAll}
      />
    </div>
  );
}

export default HelpRequestsVerification;
