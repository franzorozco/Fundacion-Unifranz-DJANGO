import { useCallback, useEffect, useMemo, useState } from "react";
import Sidebar from "../Sidebar";
import "./Solicitudes.css";
import {
  getApplications,
  updateApplication,
  bulkDecideApplications,
} from "../../services/volunteerService";
import { getSolicitudesRisks } from "../../services/agentService";
import {
  CheckCircle,
  XCircle,
  Clock,
  Check,
  Eye,
  X,
  Search,
  Bot,
  Award,
  FileDown,
  AlertTriangle,
  Download,
  Users,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import RequestsReportPreviewModal from "../ReportPreviewModal/RequestsReportPreviewModal";
import SolicitudesAgentsPanel from "./SolicitudesAgentsPanel";

function SolicitudesPage() {
  const [applications, setApplications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [activityFilter, setActivityFilter] = useState("");
  const [sortBy, setSortBy] = useState("ai_match");

  // Selección en lote
  const [selectedIds, setSelectedIds] = useState([]);
  const [batchComment, setBatchComment] = useState("");

  // IA
  const [risksSummary, setRisksSummary] = useState({ urgent: 0, conflicts: 0 });
  const [agentsPanelOpen, setAgentsPanelOpen] = useState(false);
  const [agentsPanelTab, setAgentsPanelTab] = useState("queue");

  // Modal de evaluación individual
  const [selectedApplication, setSelectedApplication] = useState(null);
  const [showModal, setShowModal] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [adminComment, setAdminComment] = useState("");
  const [loadingAction, setLoadingAction] = useState(false);

  const [notification, setNotification] = useState({
    show: false,
    type: "success",
    message: "",
  });

  const showNotification = useCallback((message, type = "success") => {
    setNotification({ show: true, type, message });
    setTimeout(() => {
      setNotification((prev) => ({ ...prev, show: false }));
    }, 3500);
  }, []);

  const statusLabels = {
    applied: "Postulado",
    invited: "Invitado",
    approved: "Aprobado",
    present: "Presente",
    rejected: "Rechazado",
    completed: "Completado",
  };

  const statusClass = {
    applied: "status-pending",
    invited: "status-invited",
    approved: "status-approved",
    present: "status-present",
    rejected: "status-rejected",
    completed: "status-completed",
  };

  const statusIcons = {
    applied: <Clock size={12} />,
    invited: <Users size={12} />,
    approved: <CheckCircle size={12} />,
    present: <Check size={12} />,
    rejected: <XCircle size={12} />,
    completed: <Check size={12} />,
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getApplications();
      setApplications(Array.isArray(res.data) ? res.data : res.data?.results || []);
      setSelectedIds([]);
    } catch (err) {
      console.error(err);
      showNotification("Error al cargar las solicitudes", "error");
    } finally {
      setLoading(false);
    }
  }, [showNotification]);

  const loadRisks = useCallback(async () => {
    try {
      const data = await getSolicitudesRisks(72, 48);
      setRisksSummary({
        urgent: data?.urgent_count || 0,
        conflicts: data?.conflicts_count || 0,
      });
    } catch {
      // No bloquear si el rol no tiene permiso IA
    }
  }, []);

  const reloadAll = useCallback(() => {
    loadData();
    loadRisks();
  }, [loadData, loadRisks]);

  useEffect(() => {
    reloadAll();
  }, [reloadAll]);

  const handleStatus = async (id, status) => {
    if (!adminComment.trim()) {
      showNotification("Debes dejar un comentario administrativo para continuar", "warning");
      return;
    }

    try {
      setLoadingAction(true);
      await updateApplication(id, { status, admin_comment: adminComment });
      showNotification(
        status === "approved"
          ? "Postulación aprobada y notificada"
          : "Postulación rechazada y notificada",
        "success"
      );
      setShowModal(false);
      setSelectedApplication(null);
      setAdminComment("");
      reloadAll();
    } catch (err) {
      console.error(err);
      const errMsg = err?.response?.data?.detail || "Error al actualizar la postulación";
      showNotification(errMsg, "error");
    } finally {
      setLoadingAction(false);
    }
  };

  const handleBulkDecision = async (decision) => {
    if (selectedIds.length === 0) return;
    const comment = batchComment.trim() || (
      decision === "approved"
        ? "Aprobado en evaluación por lote de coordinación."
        : "No seleccionado en este cupo."
    );
    try {
      setLoadingAction(true);
      const res = await bulkDecideApplications(selectedIds, decision, comment);
      const updatedCount = res?.data?.updated_ids?.length || 0;
      const skippedCount = res?.data?.skipped?.length || 0;
      showNotification(
        `${updatedCount} postulación(es) actualizada(s)${skippedCount ? ` · ${skippedCount} omitida(s) por cupo` : ""}`,
        updatedCount > 0 ? "success" : "warning"
      );
      setBatchComment("");
      reloadAll();
    } catch (err) {
      showNotification(err?.response?.data?.error || "Error procesando el lote", "error");
    } finally {
      setLoadingAction(false);
    }
  };

  const handleExportCSV = () => {
    const rows = [
      ["ID", "Voluntario", "Email", "Actividad", "Campana", "Match IA %", "Estado", "Fecha Postulacion", "Comentario"],
      ...filtered.map((a) => [
        a.id,
        `${a.user?.first_name || ""} ${a.user?.last_name || ""}`.trim() || a.user?.username,
        a.user?.email,
        a.activity?.title,
        a.activity?.campaign_title || "",
        a.agent_evaluation?.score ?? "-",
        statusLabels[a.status] || a.status,
        a.applied_at ? new Date(a.applied_at).toLocaleDateString() : "",
        a.admin_comment || "",
      ]),
    ];
    const csv = rows
      .map((r) => r.map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `postulantes_actividades_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const getInitials = (user) => {
    if (user?.first_name || user?.last_name) {
      return `${user.first_name?.[0] || ""}${user.last_name?.[0] || ""}`.toUpperCase();
    }
    return (user?.username?.[0] || user?.email?.[0] || "V").toUpperCase();
  };

  const formatDate = (dateString) => {
    if (!dateString) return "-";
    try {
      return new Date(dateString).toLocaleDateString("es-ES", {
        year: "numeric",
        month: "short",
        day: "numeric",
      });
    } catch {
      return dateString;
    }
  };

  // Métricas y filtros
  const counts = useMemo(() => {
    return {
      all: applications.length,
      applied: applications.filter((a) => a.status === "applied").length,
      approved: applications.filter((a) => a.status === "approved").length,
      present: applications.filter((a) => a.status === "present" || a.status === "completed").length,
      rejected: applications.filter((a) => a.status === "rejected").length,
    };
  }, [applications]);

  const activitiesList = useMemo(() => {
    const map = {};
    applications.forEach((a) => {
      if (a.activity?.id) {
        map[a.activity.id] = a.activity.title;
      }
    });
    return Object.entries(map).map(([id, title]) => ({ id, title }));
  }, [applications]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = applications.filter((a) => {
      if (statusFilter !== "all" && a.status !== statusFilter) return false;
      if (activityFilter && String(a.activity?.id) !== String(activityFilter)) return false;
      if (q) {
        const hay = `${a.user?.first_name || ""} ${a.user?.last_name || ""} ${a.user?.username || ""} ${a.user?.email || ""} ${a.activity?.title || ""} ${a.activity?.campaign_title || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...list];
    if (sortBy === "ai_match") {
      sorted.sort((a, b) => (b.agent_evaluation?.score || 0) - (a.agent_evaluation?.score || 0));
    } else if (sortBy === "oldest") {
      sorted.sort((a, b) => new Date(a.applied_at) - new Date(b.applied_at));
    } else {
      sorted.sort((a, b) => new Date(b.applied_at) - new Date(a.applied_at));
    }
    return sorted;
  }, [applications, search, statusFilter, activityFilter, sortBy]);

  const selectablePendingIds = filtered.filter((a) => a.status === "applied").map((a) => a.id);

  const toggleSelect = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleSelectAllPending = () => {
    if (selectedIds.length === selectablePendingIds.length && selectablePendingIds.length > 0) {
      setSelectedIds([]);
    } else {
      setSelectedIds(selectablePendingIds);
    }
  };

  const totalRisks = risksSummary.urgent + risksSummary.conflicts;

  return (
    <div className="layout sol-layout">
      <Sidebar />

      <div className="sol-container">
        {/* HEADER */}
        <div className="sol-header">
          <div>
            <h1>Postulantes a Actividades</h1>
            <p className="subtitle">
              Evaluación por match de perfil, control de cupos, detección de conflictos horarios y aprobaciones en lote
            </p>
          </div>
          <div className="sol-header-actions">
            <button
              className="sol-btn primary"
              onClick={() => {
                setAgentsPanelTab("queue");
                setAgentsPanelOpen(true);
              }}
            >
              <Bot size={15} /> Selección Óptima IA
            </button>
            <button
              className={`sol-btn ${totalRisks > 0 ? "warn" : ""}`}
              onClick={() => {
                setAgentsPanelTab("risks");
                setAgentsPanelOpen(true);
              }}
            >
              <AlertTriangle size={15} /> Riesgos{totalRisks > 0 ? ` (${totalRisks})` : ""}
            </button>
            <button className="sol-btn" onClick={() => setReportModalOpen(true)}>
              <FileDown size={15} /> Reporte PDF
            </button>
            <button className="sol-btn" onClick={handleExportCSV}>
              <Download size={15} /> CSV
            </button>
          </div>
        </div>

        {/* METRIC CARDS COMPACTAS */}
        <div className="sol-kpi-grid">
          <div className="sol-kpi-card">
            <span>Total Postulaciones</span>
            <strong>{counts.all}</strong>
          </div>
          <div className="sol-kpi-card warn">
            <span>Pendientes Evaluar</span>
            <strong>{counts.applied}</strong>
          </div>
          <div className="sol-kpi-card ok">
            <span>Aprobadas</span>
            <strong>{counts.approved}</strong>
          </div>
          <div className="sol-kpi-card info">
            <span>Presentes / Completadas</span>
            <strong>{counts.present}</strong>
          </div>
          <div className="sol-kpi-card danger">
            <span>Rechazadas</span>
            <strong>{counts.rejected}</strong>
          </div>
        </div>

        {/* TOOLBAR */}
        <div className="sol-toolbar">
          <div className="sol-filter-tabs">
            {[
              { key: "all", label: `Todos (${counts.all})` },
              { key: "applied", label: `Postulados (${counts.applied})` },
              { key: "approved", label: `Aprobados (${counts.approved})` },
              { key: "completed", label: `Completados` },
              { key: "rejected", label: `Rechazados (${counts.rejected})` },
            ].map((tab) => (
              <button
                key={tab.key}
                className={`sol-tab-btn ${statusFilter === tab.key ? "active" : ""}`}
                onClick={() => setStatusFilter(tab.key)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="sol-search-row">
            <div className="sol-search-input">
              <Search size={15} />
              <input
                placeholder="Buscar por voluntario, correo, actividad o campaña..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <select value={activityFilter} onChange={(e) => setActivityFilter(e.target.value)}>
              <option value="">Todas las actividades</option>
              {activitiesList.map((act) => (
                <option key={act.id} value={act.id}>{act.title}</option>
              ))}
            </select>

            <select value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
              <option value="ai_match">Orden: Mayor Match IA %</option>
              <option value="recent">Más recientes primero</option>
              <option value="oldest">Más antiguas primero</option>
            </select>
          </div>
        </div>

        {/* BARRA DE ACCIONES EN LOTE */}
        {selectedIds.length > 0 && (
          <div className="sol-batch-bar">
            <span>
              <strong>{selectedIds.length}</strong> postulante(s) seleccionado(s)
            </span>
            <input
              placeholder="Comentario opcional para el lote..."
              value={batchComment}
              onChange={(e) => setBatchComment(e.target.value)}
            />
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <button
                className="sol-btn primary sm"
                disabled={loadingAction}
                onClick={() => handleBulkDecision("approved")}
              >
                <CheckCircle size={13} /> Aprobar Lote
              </button>
              <button
                className="sol-btn danger sm"
                disabled={loadingAction}
                onClick={() => handleBulkDecision("rejected")}
              >
                <XCircle size={13} /> Rechazar Lote
              </button>
            </div>
          </div>
        )}

        {/* TABLA */}
        {loading ? (
          <div className="empty-state">
            <h3>Cargando postulantes...</h3>
          </div>
        ) : (
          <div className="sol-table-wrap">
            <table className="sol-table">
              <thead>
                <tr>
                  <th style={{ width: 34 }}>
                    <input
                      type="checkbox"
                      checked={selectablePendingIds.length > 0 && selectedIds.length === selectablePendingIds.length}
                      onChange={toggleSelectAllPending}
                      title="Seleccionar postulados pendientes"
                    />
                  </th>
                  <th>Voluntario</th>
                  <th>Actividad / Cupos</th>
                  <th>Match IA</th>
                  <th>Estado</th>
                  <th>Fecha</th>
                  <th>Acciones</th>
                </tr>
              </thead>

              <tbody>
                {filtered.map((a) => (
                  <tr key={a.id}>
                    <td>
                      {a.status === "applied" && (
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(a.id)}
                          onChange={() => toggleSelect(a.id)}
                        />
                      )}
                    </td>
                    <td>
                      <div className="volunteer-profile-col">
                        {a.user?.profile_image ? (
                          <img src={a.user.profile_image} alt="" className="volunteer-avatar sol-avatar" />
                        ) : (
                          <div className="volunteer-avatar sol-avatar">{getInitials(a.user)}</div>
                        )}
                        <div className="volunteer-details">
                          <span className="volunteer-name">
                            {a.user?.first_name || a.user?.last_name
                              ? `${a.user.first_name || ""} ${a.user.last_name || ""}`.trim()
                              : a.user?.username}
                          </span>
                          <span className="volunteer-email">{a.user?.email}</span>
                        </div>
                      </div>
                    </td>
                    <td>
                      <div style={{ fontWeight: 700, color: "#0f172a" }}>{a.activity?.title}</div>
                      <div style={{ fontSize: "0.74rem", color: "#64748b" }}>
                        {a.activity?.campaign_title || "Campaña"}
                        {a.activity?.required_volunteers ? (
                          <> · Cupos: <strong>{a.activity.assigned_volunteers || 0}/{a.activity.required_volunteers}</strong></>
                        ) : null}
                      </div>
                    </td>
                    <td>
                      {a.agent_evaluation ? (
                        <span
                          className={`sol-match-pill ${
                            a.agent_evaluation.is_recommended ? "ok" : "neutral"
                          }`}
                        >
                          <Bot size={12} /> {a.agent_evaluation.score}%
                        </span>
                      ) : (
                        "-"
                      )}
                    </td>
                    <td>
                      <span className={`status-badge ${statusClass[a.status] || "status-pending"}`}>
                        {statusIcons[a.status] || <Clock size={12} />}
                        <span style={{ marginLeft: 5 }}>{statusLabels[a.status] || a.status}</span>
                      </span>
                    </td>
                    <td style={{ color: "#64748b", fontSize: "0.8rem" }}>{formatDate(a.applied_at)}</td>
                    <td>
                      <button
                        className="sol-btn sm"
                        onClick={() => {
                          setSelectedApplication(a);
                          setAdminComment(a.admin_comment || "");
                          setShowModal(true);
                        }}
                      >
                        <Eye size={13} /> Evaluar
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {filtered.length === 0 && (
              <div className="empty-state" style={{ border: "none", padding: 36 }}>
                <h3>No se encontraron resultados</h3>
                <p>Prueba ajustando los filtros o el término de búsqueda.</p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* EVALUATION MODAL COMPACTO CON SCROLL FUNCIONAL */}
      <AnimatePresence>
        {showModal && selectedApplication && (
          <motion.div
            className="modal-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <motion.div
              className="application-modal"
              initial={{ scale: 0.94, opacity: 0, y: 16 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.96, opacity: 0 }}
              transition={{ duration: 0.2 }}
            >
              <div className="modal-header-banner">
                <div>
                  <h2>Evaluar Postulación a Actividad</h2>
                  <p>{selectedApplication.activity?.title} · {selectedApplication.user?.username}</p>
                </div>
                <button
                  className="modal-close"
                  onClick={() => {
                    setShowModal(false);
                    setSelectedApplication(null);
                  }}
                >
                  <X size={18} />
                </button>
              </div>

              <div className="modal-body">
                {selectedApplication.agent_evaluation && (
                  <div className={`agent-analysis-box ${selectedApplication.agent_evaluation.is_recommended ? "agent-recommended" : ""}`}>
                    <div className="agent-analysis-header">
                      <span className="agent-title">
                        <Bot size={16} /> Análisis de IA Experta
                      </span>
                      <span className="agent-score">
                        Match: {selectedApplication.agent_evaluation.score}%
                        {selectedApplication.agent_evaluation.is_recommended && (
                          <Award size={15} color="#eab308" style={{ marginLeft: 5 }} />
                        )}
                      </span>
                    </div>
                    <p className="agent-reasoning">{selectedApplication.agent_evaluation.reasoning}</p>
                  </div>
                )}

                <div className="modal-grid">
                  <div className="modal-card">
                    <strong>Correo Electrónico</strong>
                    <p>{selectedApplication.user?.email}</p>
                  </div>
                  <div className="modal-card">
                    <strong>Teléfono</strong>
                    <p>{selectedApplication.user?.telefono || "No especificado"}</p>
                  </div>
                  <div className="modal-card">
                    <strong>Ciudad / País</strong>
                    <p>
                      {selectedApplication.user?.profile?.ciudad || "N/E"},{" "}
                      {selectedApplication.user?.profile?.pais || "Bolivia"}
                    </p>
                  </div>
                  <div className="modal-card">
                    <strong>Experiencia / Horas</strong>
                    <p>
                      Nivel {selectedApplication.user?.profile?.experience_level || 1}/5 ·{" "}
                      {selectedApplication.user?.profile?.total_hours || 0}h acum.
                    </p>
                  </div>
                </div>

                {selectedApplication.user?.skills?.length > 0 && (
                  <div className="modal-section">
                    <h3>Habilidades</h3>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                      {selectedApplication.user.skills.map((s, idx) => (
                        <span
                          key={idx}
                          style={{
                            background: "#f0fdf4",
                            border: "1px solid #bbf7d0",
                            color: "#166534",
                            padding: "4px 10px",
                            borderRadius: 8,
                            fontSize: "0.78rem",
                            fontWeight: 700,
                          }}
                        >
                          {s.skill_name} ({s.level}%)
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <div className="modal-section" style={{ borderTop: "1px solid #e2e8f0", paddingTop: 14 }}>
                  <h3>Decisión de la Solicitud</h3>

                  {selectedApplication.status === "applied" ? (
                    <>
                      <p style={{ fontSize: "0.82rem", color: "#64748b", margin: "0 0 6px" }}>
                        Deja una observación o indicación (obligatoria) para aprobar o rechazar:
                      </p>
                      <textarea
                        placeholder="Ej: Aprobado para turno mañana, presentarse 15 min antes..."
                        value={adminComment}
                        onChange={(e) => setAdminComment(e.target.value)}
                        rows={3}
                      />

                      <div className="modal-actions">
                        <button
                          className="approve-btn"
                          disabled={!adminComment.trim() || loadingAction}
                          onClick={() => handleStatus(selectedApplication.id, "approved")}
                        >
                          <CheckCircle size={16} /> Aprobar Postulación
                        </button>

                        <button
                          className="reject-btn"
                          disabled={!adminComment.trim() || loadingAction}
                          onClick={() => handleStatus(selectedApplication.id, "rejected")}
                        >
                          <XCircle size={16} /> Rechazar Postulación
                        </button>
                      </div>
                    </>
                  ) : (
                    <div
                      className="modal-card"
                      style={{
                        background: selectedApplication.status === "approved" ? "#f0fdf4" : "#fef2f2",
                        borderColor: selectedApplication.status === "approved" ? "#bbf7d0" : "#fecaca",
                      }}
                    >
                      <div style={{ fontWeight: 700, fontSize: "0.86rem", marginBottom: 4 }}>
                        Estado: {statusLabels[selectedApplication.status] || selectedApplication.status}
                      </div>
                      <p style={{ fontWeight: "normal", color: "#475569" }}>
                        <strong>Comentario registrado:</strong> {selectedApplication.admin_comment || "Sin comentarios"}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* TOAST NOTIFICATION */}
      <AnimatePresence>
        {notification.show && (
          <motion.div
            className={`notification-toast ${notification.type}`}
            initial={{ opacity: 0, y: -30, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.94 }}
            transition={{ duration: 0.2 }}
          >
            {notification.type === "success" ? (
              <CheckCircle size={18} />
            ) : notification.type === "error" ? (
              <XCircle size={18} />
            ) : (
              <Clock size={18} />
            )}
            <span>{notification.message}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {reportModalOpen && (
        <RequestsReportPreviewModal
          onClose={() => setReportModalOpen(false)}
          data={{ applications }}
        />
      )}

      <SolicitudesAgentsPanel
        isOpen={agentsPanelOpen}
        initialTab={agentsPanelTab}
        onClose={() => setAgentsPanelOpen(false)}
        onSolicitudesUpdated={reloadAll}
      />
    </div>
  );
}

export default SolicitudesPage;
