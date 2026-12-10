import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import Sidebar from "../Sidebar";
import "./RequestsVolunteers.css";
import "../Users.css";
import {
  getVolunteerApplications,
  reviewVolunteerApplication,
  approveVolunteerApplication,
  rejectVolunteerApplication,
  scheduleInterview,
} from "../../services/volunteerService";
import {
  getVolunteerIntakeRanking,
  getVolunteerIntakeRisks,
} from "../../services/agentService";
import { motion, AnimatePresence } from "framer-motion";
import VolunteerRequestsReportPreviewModal from "../ReportPreviewModal/VolunteerRequestsReportPreviewModal";
import VolunteerRequestsAgentsPanel from "./VolunteerRequestsAgentsPanel";
import {
  CheckCircle,
  XCircle,
  Clock,
  Eye,
  FileText,
  X,
  CalendarPlus,
  ClipboardCheck,
  AlertCircle,
  Search,
  FileDown,
  Bot,
  AlertTriangle,
  Download,
  Award,
  HeartPulse,
  Phone,
  Compass,
} from "lucide-react";

function RequestsVolunteers() {
  const navigate = useNavigate();
  const [applications, setApplications] = useState([]);
  const [loading, setLoading] = useState(true);

  // Filtros y ordenamiento
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [cityFilter, setCityFilter] = useState("");
  const [sortBy, setSortBy] = useState("ai_score");

  // Inteligencia Artificial (Screening + Riesgos + Onboarding)
  const [rankingByApp, setRankingByApp] = useState({});
  const [risksSummary, setRisksSummary] = useState({ sla: 0, health: 0, docs: 0 });
  const [agentsPanelOpen, setAgentsPanelOpen] = useState(false);
  const [agentsPanelTab, setAgentsPanelTab] = useState("ranking");
  const [agentsFocusAppId, setAgentsFocusAppId] = useState(null);

  // Modales
  const [selectedApplication, setSelectedApplication] = useState(null);
  const [adminComment, setAdminComment] = useState("");
  const [actionBusy, setActionBusy] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [showScheduleModal, setShowScheduleModal] = useState(false);

  const [scheduleData, setScheduleData] = useState({
    scheduled_date: "",
    scheduled_time: "",
    location: "",
    notes: "",
  });

  const [notification, setNotification] = useState({
    show: false,
    type: "success",
    message: "",
  });

  const statusLabels = {
    pending: "Pendiente",
    under_review: "En revisión",
    interview_scheduled: "Entrevista",
    approved: "Aprobado",
    rejected: "Rechazado",
  };

  const statusClass = {
    pending: "pending",
    under_review: "warning",
    interview_scheduled: "interview",
    approved: "accepted",
    rejected: "rejected",
  };

  const statusIcons = {
    pending: <Clock size={12} />,
    under_review: <Eye size={12} />,
    interview_scheduled: <CalendarPlus size={12} />,
    approved: <CheckCircle size={12} />,
    rejected: <XCircle size={12} />,
  };

  const showNotification = useCallback((type, message) => {
    setNotification({ show: true, type, message });
    setTimeout(() => {
      setNotification({ show: false, type: "success", message: "" });
    }, 3000);
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getVolunteerApplications();
      setApplications(Array.isArray(res.data) ? res.data : res.data?.results || []);
    } catch (err) {
      console.error(err);
      showNotification("error", "Error al cargar las postulaciones");
    } finally {
      setLoading(false);
    }
  }, [showNotification]);

  const loadAiInsights = useCallback(async () => {
    try {
      const [rankRes, riskRes] = await Promise.all([
        getVolunteerIntakeRanking("all", 60),
        getVolunteerIntakeRisks(48),
      ]);
      const map = {};
      (rankRes?.applications || []).forEach((item) => {
        map[item.application_id] = item;
      });
      setRankingByApp(map);
      setRisksSummary({
        sla: riskRes?.sla_breaches_count || 0,
        health: riskRes?.health_alerts_count || 0,
        docs: riskRes?.doc_alerts_count || 0,
      });
    } catch {
      // No bloquear la operación si el usuario no tiene permiso IA
    }
  }, []);

  const reloadAll = useCallback(() => {
    loadData();
    loadAiInsights();
  }, [loadData, loadAiInsights]);

  useEffect(() => {
    reloadAll();
  }, [reloadAll]);

  const openDetailModal = (app) => {
    setSelectedApplication(app);
    setAdminComment(app.admin_comment || "");
  };

  const openAgentsPanel = (tab = "ranking", appId = null) => {
    setAgentsFocusAppId(appId);
    setAgentsPanelTab(tab);
    setAgentsPanelOpen(true);
  };

  // =====================================================
  // ACCIONES OPERATIVAS REALES
  // =====================================================
  const handleReview = async (id) => {
    setActionBusy(true);
    try {
      await reviewVolunteerApplication(id);
      reloadAll();
      setSelectedApplication(null);
      showNotification("success", "Postulación marcada en revisión");
    } catch (err) {
      console.error(err);
      showNotification("error", "Error al actualizar postulación");
    } finally {
      setActionBusy(false);
    }
  };

  const handleApprove = async (id) => {
    setActionBusy(true);
    try {
      await approveVolunteerApplication(id, adminComment.trim());
      reloadAll();
      setSelectedApplication(null);
      showNotification("success", "Postulación aprobada y perfil de voluntario activado");
    } catch (err) {
      console.error(err);
      showNotification("error", err?.response?.data?.error || "Error al aprobar postulación");
    } finally {
      setActionBusy(false);
    }
  };

  const handleReject = async (id) => {
    setActionBusy(true);
    try {
      await rejectVolunteerApplication(id, adminComment.trim());
      reloadAll();
      setSelectedApplication(null);
      showNotification("success", "Postulación rechazada y notificada");
    } catch (err) {
      console.error(err);
      showNotification("error", err?.response?.data?.error || "Error al rechazar postulación");
    } finally {
      setActionBusy(false);
    }
  };

  const handleExportCSV = () => {
    const rows = [
      ["ID", "Nombre", "Apellido", "CI", "Email", "Telefono", "Ciudad", "Ocupacion", "Disponibilidad", "Score IA", "Estado", "Fecha"],
      ...filtered.map((a) => [
        a.id,
        a.nombre,
        a.apellido,
        a.ci,
        a.user_email,
        a.telefono,
        a.ciudad,
        a.ocupacion,
        a.disponibilidad,
        rankingByApp[a.id]?.suitability_score ?? "-",
        statusLabels[a.status] || a.status,
        new Date(a.created_at).toLocaleDateString(),
      ]),
    ];
    const csv = rows
      .map((r) => r.map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `postulaciones_voluntariado_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  // =====================================================
  // DERIVADOS Y FILTROS
  // =====================================================
  const cities = useMemo(() => {
    return Array.from(new Set(applications.map((a) => (a.ciudad || "").trim()).filter(Boolean))).sort();
  }, [applications]);

  const counts = useMemo(() => {
    return {
      all: applications.length,
      pending: applications.filter((a) => a.status === "pending").length,
      under_review: applications.filter((a) => a.status === "under_review").length,
      interview_scheduled: applications.filter((a) => a.status === "interview_scheduled").length,
      approved: applications.filter((a) => a.status === "approved").length,
      rejected: applications.filter((a) => a.status === "rejected").length,
      high_fit: applications.filter((a) => (rankingByApp[a.id]?.suitability_score || 0) >= 75).length,
    };
  }, [applications, rankingByApp]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = applications.filter((a) => {
      if (statusFilter !== "all" && a.status !== statusFilter) return false;
      if (cityFilter && (a.ciudad || "").trim() !== cityFilter) return false;
      if (q) {
        const hay = `${a.nombre} ${a.apellido} ${a.username} ${a.user_email} ${a.ci} ${a.ocupacion} ${a.ciudad}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...list];
    if (sortBy === "ai_score") {
      sorted.sort((a, b) => {
        const sa = rankingByApp[a.id]?.suitability_score ?? -1;
        const sb = rankingByApp[b.id]?.suitability_score ?? -1;
        if (sb !== sa) return sb - sa;
        return new Date(b.created_at) - new Date(a.created_at);
      });
    } else if (sortBy === "oldest") {
      sorted.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
    } else {
      sorted.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    }
    return sorted;
  }, [applications, statusFilter, cityFilter, search, sortBy, rankingByApp]);

  const totalRisks = risksSummary.sla + risksSummary.health + risksSummary.docs;

  return (
    <div className="layout rv-layout">
      <Sidebar />
      <div className="rv-container">
        {/* HEADER */}
        <div className="rv-header">
          <div>
            <h1>Solicitudes de Voluntariado</h1>
            <p className="subtitle">
              Evaluación de idoneidad IA, control documental/médico, entrevistas y activación de voluntarios
            </p>
          </div>

          <div className="rv-header-actions">
            <button className="rv-btn primary" onClick={() => openAgentsPanel("ranking")}>
              <Bot size={15} /> Agentes Admisión IA
            </button>
            <button
              className={`rv-btn ${totalRisks > 0 ? "warn" : ""}`}
              onClick={() => openAgentsPanel("risks")}
            >
              <AlertTriangle size={15} /> Riesgos{totalRisks > 0 ? ` (${totalRisks})` : ""}
            </button>
            <button className="rv-btn" onClick={() => navigate("/volunteer-interviews")}>
              <CalendarPlus size={15} /> Entrevistas
            </button>
            <button className="rv-btn" onClick={() => setReportModalOpen(true)}>
              <FileDown size={15} /> Reporte PDF
            </button>
            <button className="rv-btn" onClick={handleExportCSV}>
              <Download size={15} /> CSV
            </button>
          </div>
        </div>

        {/* KPI STRIP */}
        <div className="rv-kpi-grid">
          <div className="rv-kpi-card">
            <span>Total</span>
            <strong>{counts.all}</strong>
          </div>
          <div className="rv-kpi-card warn">
            <span>Pendientes</span>
            <strong>{counts.pending}</strong>
          </div>
          <div className="rv-kpi-card info">
            <span>En Revisión / Cita</span>
            <strong>{counts.under_review + counts.interview_scheduled}</strong>
          </div>
          <div className="rv-kpi-card ok">
            <span>Aprobados</span>
            <strong>{counts.approved}</strong>
          </div>
          <div className="rv-kpi-card purple">
            <span>Alta Idoneidad IA</span>
            <strong>{counts.high_fit}</strong>
          </div>
        </div>

        {/* FILTROS */}
        <div className="rv-toolbar">
          <div className="rv-status-tabs">
            {[
              ["all", `Todas (${counts.all})`],
              ["pending", `Pendientes (${counts.pending})`],
              ["under_review", `En revisión (${counts.under_review})`],
              ["interview_scheduled", `Entrevista (${counts.interview_scheduled})`],
              ["approved", `Aprobados (${counts.approved})`],
              ["rejected", `Rechazados (${counts.rejected})`],
            ].map(([key, label]) => (
              <button
                key={key}
                className={`rv-tab-pill ${statusFilter === key ? "active" : ""}`}
                onClick={() => setStatusFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="rv-search-row">
            <div className="rv-search-input">
              <Search size={15} />
              <input
                placeholder="Buscar por nombre, email, CI, ocupación..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <select value={cityFilter} onChange={(e) => setCityFilter(e.target.value)}>
              <option value="">Todas las ciudades</option>
              {cities.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>

            <select value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
              <option value="ai_score">Orden: Score IA (Idoneidad)</option>
              <option value="recent">Más recientes primero</option>
              <option value="oldest">Más antiguas (SLA)</option>
            </select>
          </div>
        </div>

        {/* TABLE */}
        {loading ? (
          <div className="empty-state">
            <h3>Cargando postulaciones...</h3>
          </div>
        ) : (
          <div className="users-table-container rv-table-wrap">
            <table className="users-table rv-table">
              <thead>
                <tr>
                  <th>Postulante</th>
                  <th>Ciudad / Disp.</th>
                  <th>Idoneidad IA</th>
                  <th>Estado</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((a) => {
                  const rankInfo = rankingByApp[a.id];
                  return (
                    <tr key={a.id}>
                      <td>
                        <div className="donor-profile-col">
                          <div className="donor-avatar" style={{ background: "linear-gradient(135deg, #0d9488, #14b8a6)" }}>
                            {(a.nombre?.[0] || a.user_email?.[0] || "V").toUpperCase()}
                          </div>
                          <div className="donor-details">
                            <span className="donor-name">
                              #{a.id} · {a.nombre} {a.apellido}
                            </span>
                            <span className="donor-email">
                              {a.user_email} · {a.ocupacion}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td>
                        <div style={{ fontSize: "0.82rem", fontWeight: 600 }}>{a.ciudad || "N/E"}</div>
                        <span className="rv-sub-badge">{a.disponibilidad}</span>
                      </td>
                      <td>
                        {rankInfo ? (
                          <div>
                            <span className={`rv-ai-pill ${rankInfo.tier}`}>
                              <Award size={11} /> {rankInfo.suitability_score}/100
                            </span>
                            <div style={{ fontSize: "0.72rem", color: "#64748b", marginTop: 2 }}>
                              {(rankInfo.detected_skills || [])[0]}
                            </div>
                          </div>
                        ) : (
                          <span style={{ fontSize: "0.78rem", color: "#94a3b8" }}>-</span>
                        )}
                      </td>
                      <td>
                        <span className={`status ${statusClass[a.status]}`}>
                          {statusIcons[a.status]}
                          <span style={{ marginLeft: 4 }}>{statusLabels[a.status]}</span>
                        </span>
                        {a.interview_info && (
                          <div style={{ fontSize: "0.72rem", color: "#0369a1", marginTop: 3 }}>
                            Cita: {a.interview_info.interview_date} {a.interview_info.interview_time}
                          </div>
                        )}
                      </td>
                      <td>
                        <div className="rv-row-actions">
                          <button className="rv-btn sm" onClick={() => openDetailModal(a)}>
                            <Eye size={13} /> Revisar
                          </button>
                          <button
                            className="rv-btn sm"
                            onClick={() => openAgentsPanel("onboarding", a.id)}
                            title="Ver compatibilidad de onboarding IA"
                          >
                            <Compass size={13} /> Onboarding
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {filtered.length === 0 && (
              <div className="empty-state" style={{ border: "none", padding: 32 }}>
                <h3>No hay postulaciones con este filtro</h3>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ================================================= */}
      {/* MODAL DETALLE COMPLETO + DECISIONES REALES */}
      {/* ================================================= */}
      {selectedApplication && (
        <div className="modal-overlay">
          <div className="modal-content rv-modal-compact">
            <button className="modal-close" onClick={() => setSelectedApplication(null)}>
              <X size={18} />
            </button>

            <div className="rv-modal-head">
              {selectedApplication.foto_actual && (
                <img
                  src={selectedApplication.foto_actual}
                  alt=""
                  className="volunteer-photo rv-photo-sm"
                />
              )}
              <div>
                <h2 className="modal-title" style={{ fontSize: "1.25rem" }}>
                  #{selectedApplication.id} · {selectedApplication.nombre} {selectedApplication.apellido}
                </h2>
                <p className="modal-subtitle" style={{ margin: "2px 0 6px" }}>
                  {selectedApplication.user_email} · CI: {selectedApplication.ci}
                </p>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <span className={`status ${statusClass[selectedApplication.status]}`}>
                    {statusLabels[selectedApplication.status]}
                  </span>
                  {rankingByApp[selectedApplication.id] && (
                    <span className={`rv-ai-pill ${rankingByApp[selectedApplication.id].tier}`}>
                      <Award size={11} /> Idoneidad IA {rankingByApp[selectedApplication.id].suitability_score}/100
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="modal-grid rv-grid-compact">
              <div className="modal-card">
                <strong>Teléfono y Ciudad</strong>
                <p>{selectedApplication.telefono} · {selectedApplication.ciudad}</p>
              </div>
              <div className="modal-card">
                <strong>Ocupación y Disponibilidad</strong>
                <p>{selectedApplication.ocupacion} · {selectedApplication.disponibilidad}</p>
              </div>
              <div className="modal-card">
                <strong>Dirección</strong>
                <p>{selectedApplication.direccion}</p>
              </div>
              <div className="modal-card">
                <strong><Phone size={12} /> Contacto de Emergencia</strong>
                <p>{selectedApplication.contacto_emergencia || "No registrado"} ({selectedApplication.telefono_emergencia || "-"})</p>
              </div>
            </div>

            {selectedApplication.salud && (
              <div className="rv-health-banner">
                <HeartPulse size={15} />
                <span><strong>Observación médica / salud:</strong> {selectedApplication.salud}</span>
              </div>
            )}

            <div className="modal-section" style={{ marginTop: 14 }}>
              <h3>Motivación y Experiencia</h3>
              <p><strong>Motivación:</strong> {selectedApplication.motivacion}</p>
              <p style={{ marginTop: 4 }}><strong>Experiencia:</strong> {selectedApplication.experiencia || "Sin experiencia previa declarada"}</p>
            </div>

            {selectedApplication.interview_info && (
              <div className="rv-interview-banner">
                <strong>Entrevista programada:</strong> {selectedApplication.interview_info.interview_date} a las{" "}
                {selectedApplication.interview_info.interview_time} · {selectedApplication.interview_info.location || "Sede"}
              </div>
            )}

            <div className="modal-section" style={{ marginTop: 12 }}>
              <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, color: "#475569", marginBottom: 4 }}>
                Observación / Comentario Administrativo (opcional)
              </label>
              <textarea
                rows={2}
                value={adminComment}
                onChange={(e) => setAdminComment(e.target.value)}
                placeholder="Motivo de aprobación, rechazo o nota interna..."
                style={{ width: "100%", borderRadius: 9, border: "1px solid #cbd5e1", padding: "8px 10px", fontSize: "0.84rem", boxSizing: "border-box" }}
              />
            </div>

            <div className="modal-actions rv-modal-actions">
              {selectedApplication.carnet_identidad && (
                <a
                  href={selectedApplication.carnet_identidad}
                  target="_blank"
                  rel="noreferrer"
                  className="document-btn rv-btn"
                >
                  <FileText size={14} /> Ver Carnet
                </a>
              )}

              {selectedApplication.status === "pending" && (
                <button
                  className="review-btn rv-btn warn"
                  disabled={actionBusy}
                  onClick={() => handleReview(selectedApplication.id)}
                >
                  <ClipboardCheck size={14} /> En Revisión
                </button>
              )}

              {selectedApplication.status !== "approved" && selectedApplication.status !== "rejected" && (
                <>
                  <button
                    className="schedule-btn rv-btn"
                    disabled={actionBusy}
                    onClick={() => setShowScheduleModal(true)}
                  >
                    <CalendarPlus size={14} /> Agendar Entrevista
                  </button>
                  <button
                    className="rv-btn primary"
                    disabled={actionBusy}
                    onClick={() => handleApprove(selectedApplication.id)}
                  >
                    <CheckCircle size={14} /> Aprobar Voluntario
                  </button>
                  <button
                    className="rv-btn danger"
                    disabled={actionBusy}
                    onClick={() => handleReject(selectedApplication.id)}
                  >
                    <XCircle size={14} /> Rechazar
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL AGENDAR ENTREVISTA */}
      {showScheduleModal && selectedApplication && (
        <div className="modal-overlay" style={{ zIndex: 2050 }}>
          <div className="schedule-modal">
            <button className="modal-close" onClick={() => setShowScheduleModal(false)}>
              <X size={18} />
            </button>

            <h2 className="modal-title" style={{ fontSize: "1.2rem" }}>Agendar Entrevista</h2>
            <p className="modal-subtitle">
              Postulante: <strong>{selectedApplication.nombre} {selectedApplication.apellido}</strong> ({selectedApplication.user_email})
            </p>

            <div className="schedule-form" style={{ marginTop: 14 }}>
              <div className="rv-form-row">
                <div className="schedule-field" style={{ flex: 1 }}>
                  <label>Fecha *</label>
                  <input
                    type="date"
                    value={scheduleData.scheduled_date}
                    onChange={(e) => setScheduleData({ ...scheduleData, scheduled_date: e.target.value })}
                  />
                </div>
                <div className="schedule-field" style={{ flex: 1 }}>
                  <label>Hora *</label>
                  <input
                    type="time"
                    value={scheduleData.scheduled_time}
                    onChange={(e) => setScheduleData({ ...scheduleData, scheduled_time: e.target.value })}
                  />
                </div>
              </div>

              <div className="schedule-field">
                <label>Lugar / Modalidad *</label>
                <input
                  type="text"
                  placeholder="Dirección de sede o enlace Meet/Zoom"
                  value={scheduleData.location}
                  onChange={(e) => setScheduleData({ ...scheduleData, location: e.target.value })}
                />
              </div>

              <div className="schedule-field">
                <label>Indicaciones</label>
                <textarea
                  rows={3}
                  placeholder="Ej: traer carnet original..."
                  value={scheduleData.notes}
                  onChange={(e) => setScheduleData({ ...scheduleData, notes: e.target.value })}
                />
              </div>
            </div>

            <div className="modal-actions" style={{ justifyContent: "flex-end", marginTop: 18 }}>
              <button className="rv-btn" onClick={() => setShowScheduleModal(false)}>
                Cancelar
              </button>
              <button
                className="rv-btn primary"
                onClick={async () => {
                  try {
                    if (!scheduleData.scheduled_date || !scheduleData.scheduled_time || !scheduleData.location) {
                      showNotification("error", "Completa fecha, hora y lugar");
                      return;
                    }
                    await scheduleInterview(selectedApplication.id, {
                      interview_date: scheduleData.scheduled_date,
                      interview_time: scheduleData.scheduled_time,
                      location: scheduleData.location,
                      notes: scheduleData.notes,
                    });
                    showNotification("success", "Entrevista agendada y notificada");
                    setShowScheduleModal(false);
                    setSelectedApplication(null);
                    setScheduleData({ scheduled_date: "", scheduled_time: "", location: "", notes: "" });
                    reloadAll();
                  } catch (err) {
                    console.error(err);
                    showNotification("error", "Error al agendar entrevista");
                  }
                }}
              >
                <CheckCircle size={14} /> Guardar Cita
              </button>
            </div>
          </div>
        </div>
      )}

      <AnimatePresence>
        {notification.show && (
          <motion.div
            className={`notification-toast ${notification.type}`}
            initial={{ opacity: 0, y: -30, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.9 }}
          >
            {notification.type === "success" ? <CheckCircle size={18} /> : <AlertCircle size={18} />}
            <span>{notification.message}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {reportModalOpen && (
        <VolunteerRequestsReportPreviewModal
          onClose={() => setReportModalOpen(false)}
          data={{ applications }}
        />
      )}

      <VolunteerRequestsAgentsPanel
        isOpen={agentsPanelOpen}
        initialTab={agentsPanelTab}
        focusApplicationId={agentsFocusAppId}
        applications={applications}
        onClose={() => setAgentsPanelOpen(false)}
        onApplicationsUpdated={reloadAll}
      />
    </div>
  );
}

export default RequestsVolunteers;
