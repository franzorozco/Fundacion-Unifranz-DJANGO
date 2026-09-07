import { useEffect, useState } from "react";
import Sidebar from "../Sidebar";
import "./Solicitudes.css";
import { getApplications, updateApplication } from "../../services/volunteerService";
import { CheckCircle, XCircle, Clock, Check, Eye, X, Search, ClipboardList, Bot, Award, FileDown } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import RequestsReportPreviewModal from "../ReportPreviewModal/RequestsReportPreviewModal";

function SolicitudesPage() {
  const [applications, setApplications] = useState([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  
  // Modal states
  const [selectedApplication, setSelectedApplication] = useState(null);
  const [showModal, setShowModal] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [adminComment, setAdminComment] = useState("");
  const [loadingAction, setLoadingAction] = useState(false);

  // Notification state
  const [notification, setNotification] = useState({
    show: false,
    type: "success",
    message: ""
  });

  const showNotification = (message, type = "success") => {
    setNotification({
      show: true,
      type,
      message
    });

    setTimeout(() => {
      setNotification((prev) => ({
        ...prev,
        show: false
      }));
    }, 3500);
  };

  const statusLabels = {
    applied: "Postulado",
    approved: "Aprobado",
    rejected: "Rechazado",
    completed: "Completado",
  };

  const statusClass = {
    applied: "status-pending",
    approved: "status-approved",
    rejected: "status-rejected",
    completed: "status-completed",
  };

  const statusIcons = {
    applied: <Clock size={16} />,
    approved: <CheckCircle size={16} />,
    rejected: <XCircle size={16} />,
    completed: <Check size={16} />,
  };

  const loadData = async () => {
    try {
      const res = await getApplications();
      setApplications(res.data);
    } catch (err) {
      console.error(err);
      showNotification("Error al cargar las solicitudes", "error");
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleStatus = async (id, status) => {
    if (!adminComment.trim()) {
      showNotification("Debes dejar un comentario administrativo para continuar", "warning");
      return;
    }

    try {
      setLoadingAction(true);
      await updateApplication(id, {
        status,
        admin_comment: adminComment
      });

      showNotification(
        status === "approved"
          ? "Postulación aprobada correctamente"
          : "Postulación rechazada",
        "success"
      );

      setShowModal(false);
      setSelectedApplication(null);
      setAdminComment("");
      loadData();
    } catch (err) {
      console.error(err);
      showNotification("Error al actualizar la postulación", "error");
    } finally {
      setLoadingAction(false);
    }
  };

  const getInitials = (user) => {
    if (user?.first_name || user?.last_name) {
      return `${user.first_name?.[0] || ""}${user.last_name?.[0] || ""}`.toUpperCase();
    }
    return (user?.username?.[0] || user?.email?.[0] || "V").toUpperCase();
  };

  const formatDate = (dateString) => {
    if (!dateString) return "Fecha no registrada";
    try {
      const date = new Date(dateString);
      return date.toLocaleDateString("es-ES", {
        year: "numeric",
        month: "short",
        day: "numeric",
      });
    } catch (e) {
      return dateString;
    }
  };

  // Metrics
  const totalCount = applications.length;
  const pendingCount = applications.filter((a) => a.status === "applied").length;
  const approvedCount = applications.filter((a) => a.status === "approved").length;
  const rejectedCount = applications.filter((a) => a.status === "rejected").length;

  const filtered = applications.filter((a) => {
    const nameMatch = (
      (a.user?.first_name || "") + " " + (a.user?.last_name || "") + " " + (a.user?.username || "") + " " + (a.user?.email || "")
    )
      .toLowerCase()
      .includes(search.toLowerCase());

    const activityMatch = (a.activity?.title || "").toLowerCase().includes(search.toLowerCase());
    const matchesSearch = nameMatch || activityMatch;
    
    const matchesStatus = statusFilter === "all" ? true : a.status === statusFilter;
    
    return matchesSearch && matchesStatus;
  });

  return (
    <div className="layout">
      <Sidebar />

      <div className="users-container">
        {/* HEADER */}
        <div className="users-header">
          <div>
            <h1>Postulantes a Actividades</h1>
            <p className="subtitle">Gestión y evaluación de postulaciones de voluntarios</p>
          </div>
          <button className="secondary-btn" style={{display: "flex", alignItems: "center", gap: "8px", background: "#ecfdf5", color: "#10b981", border: "1px solid #10b981", padding: "10px 16px", borderRadius: "10px", fontWeight: "600", cursor: "pointer"}} onClick={() => setReportModalOpen(true)}>
            <FileDown size={16} />
            Generar Reporte
          </button>
        </div>

        {/* METRIC CARDS */}
        <div className="stats-grid">
          <div className="stat-card total">
            <div className="stat-info">
              <h3>Total Solicitudes</h3>
              <p className="stat-value">{totalCount}</p>
            </div>
            <div className="stat-icon-box">
              <ClipboardList size={24} />
            </div>
          </div>
          <div className="stat-card pending">
            <div className="stat-info">
              <h3>Pendientes</h3>
              <p className="stat-value">{pendingCount}</p>
            </div>
            <div className="stat-icon-box">
              <Clock size={24} />
            </div>
          </div>
          <div className="stat-card approved">
            <div className="stat-info">
              <h3>Aprobadas</h3>
              <p className="stat-value">{approvedCount}</p>
            </div>
            <div className="stat-icon-box">
              <CheckCircle size={24} />
            </div>
          </div>
          <div className="stat-card rejected">
            <div className="stat-info">
              <h3>Rechazadas</h3>
              <p className="stat-value">{rejectedCount}</p>
            </div>
            <div className="stat-icon-box">
              <XCircle size={24} />
            </div>
          </div>
        </div>

        {/* TOOLBAR */}
        <div className="toolbar-container">
          <div className="filter-tabs">
            {[
              { key: "all", label: "Todos", count: totalCount },
              { key: "applied", label: "Pendientes", count: pendingCount },
              { key: "approved", label: "Aprobados", count: approvedCount },
              { key: "rejected", label: "Rechazados", count: rejectedCount }
            ].map((tab) => (
              <button
                key={tab.key}
                className={`filter-tab-btn ${statusFilter === tab.key ? "active" : ""}`}
                onClick={() => setStatusFilter(tab.key)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="search-box-wrapper">
            <Search size={18} />
            <input
              placeholder="Buscar por voluntario o actividad..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        {/* TABLA */}
        <div className="users-table-container">
          <table className="users-table">
            <thead>
              <tr>
                <th>Voluntario</th>
                <th>Actividad</th>
                <th>Fecha Solicitud</th>
                <th>Estado</th>
                <th>Acciones</th>
              </tr>
            </thead>

            <tbody>
              {filtered.map((a) => (
                <tr key={a.id}>
                  <td>
                    <div className="volunteer-profile-col">
                      {a.user?.profile_image ? (
                        <img src={a.user.profile_image} alt="" className="volunteer-avatar" />
                      ) : (
                        <div className="volunteer-avatar">
                          {getInitials(a.user)}
                        </div>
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
                    <div style={{ fontWeight: 600, color: "#0f172a" }}>{a.activity?.title}</div>
                  </td>
                  <td>
                    <div style={{ color: "#64748b", fontSize: "0.9rem" }}>{formatDate(a.applied_at)}</div>
                  </td>
                  <td>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        <span className={`status-badge ${statusClass[a.status]}`}>
                        {statusIcons[a.status]}
                        <span style={{ marginLeft: "6px" }}>
                            {statusLabels[a.status] || a.status}
                        </span>
                        </span>
                        
                        {a.agent_evaluation && (
                            <span className="agent-table-badge" style={{ fontSize: '0.75rem', display: 'flex', alignItems: 'center', gap: '4px', color: a.agent_evaluation.is_recommended ? '#059669' : '#64748b', fontWeight: 600 }}>
                                <Bot size={14} /> Match: {a.agent_evaluation.score}%
                            </span>
                        )}
                    </div>
                  </td>

                  <td>
                    <div className="table-actions">
                      <button
                        className="info-btn"
                        onClick={() => {
                          setSelectedApplication(a);
                          setAdminComment(a.admin_comment || "");
                          setShowModal(true);
                        }}
                      >
                        <Eye size={16} />
                        Evaluar
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {filtered.length === 0 && (
            <div className="empty-state" style={{ border: "none" }}>
              <div className="empty-state-icon">
                <Search size={32} />
              </div>
              <h3>No se encontraron resultados</h3>
              <p>Prueba ajustando los filtros o el término de búsqueda.</p>
            </div>
          )}
        </div>
      </div>

      {/* EVALUATION MODAL */}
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
              initial={{ scale: 0.85, opacity: 0, y: 30 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0 }}
              transition={{ duration: 0.25 }}
            >
              {/* HEADER BANNER */}
              <div className="modal-header-banner">
                <h2>Evaluar Postulación a Actividad</h2>
                <p>Evalúa el perfil del voluntario y registra los comentarios para esta asignación.</p>
                <button
                  className="modal-close"
                  onClick={() => {
                    setShowModal(false);
                    setSelectedApplication(null);
                  }}
                >
                  <X size={20} />
                </button>
              </div>

              <div className="modal-body">
                {/* AGENT EVALUATION (NEW) */}
                {selectedApplication.agent_evaluation && selectedApplication.status === "applied" && (
                    <div className={`agent-analysis-box ${selectedApplication.agent_evaluation.is_recommended ? 'agent-recommended' : ''}`}>
                        <div className="agent-analysis-header">
                            <span className="agent-title">
                                <Bot size={18} /> Análisis de IA Experta
                            </span>
                            <span className="agent-score">
                                Match: {selectedApplication.agent_evaluation.score}%
                                {selectedApplication.agent_evaluation.is_recommended && <Award size={18} color="#eab308" style={{marginLeft: "6px"}}/>}
                            </span>
                        </div>
                        <p className="agent-reasoning">{selectedApplication.agent_evaluation.reasoning}</p>
                    </div>
                )}

                {/* GENERAL INFO */}
                <div className="modal-grid">
                  <div className="modal-card">
                    <strong>Actividad</strong>
                    <p>{selectedApplication.activity?.title}</p>
                  </div>
                  <div className="modal-card">
                    <strong>Usuario</strong>
                    <p>{selectedApplication.user?.username}</p>
                  </div>
                  <div className="modal-card">
                    <strong>Correo Electrónico</strong>
                    <p>{selectedApplication.user?.email}</p>
                  </div>
                  <div className="modal-card">
                    <strong>Teléfono</strong>
                    <p>{selectedApplication.user?.telefono || "No especificado"}</p>
                  </div>
                </div>

                {/* EXTRA PROFILE INFO */}
                <div className="modal-grid" style={{ marginTop: "16px" }}>
                  <div className="modal-card">
                    <strong>Ciudad / País</strong>
                    <p>
                      {selectedApplication.user?.profile?.ciudad || "No especificada"},{" "}
                      {selectedApplication.user?.profile?.pais || "No especificado"}
                    </p>
                  </div>
                  <div className="modal-card">
                    <strong>Nivel de Experiencia</strong>
                    <p>{selectedApplication.user?.profile?.experience_level || "1"} de 5</p>
                  </div>
                  <div className="modal-card">
                    <strong>Horas Disponibles / Semanal</strong>
                    <p>{selectedApplication.user?.profile?.available_hours_per_week || "0"} hrs</p>
                  </div>
                  <div className="modal-card">
                    <strong>Total Horas Acumuladas</strong>
                    <p>{selectedApplication.user?.profile?.total_hours || "0"} hrs</p>
                  </div>
                </div>

                {/* BIO */}
                {selectedApplication.user?.bio && (
                  <div className="modal-section">
                    <h3>Biografía del Voluntario</h3>
                    <div className="modal-card" style={{ background: "#f8fafc" }}>
                      <p style={{ fontWeight: "normal", color: "#475569", lineHeight: "1.6", margin: 0 }}>
                        {selectedApplication.user.bio}
                      </p>
                    </div>
                  </div>
                )}

                {/* SKILLS */}
                {selectedApplication.user?.skills && selectedApplication.user.skills.length > 0 && (
                  <div className="modal-section">
                    <h3>Habilidades</h3>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: "12px", marginTop: "10px" }}>
                      {selectedApplication.user.skills.map((s, idx) => (
                        <div key={idx} className="modal-card" style={{ background: "#f0fdf4", borderColor: "#bbf7d0" }}>
                          <strong style={{ color: "#166534", marginBottom: "4px" }}>{s.skill_name}</strong>
                          <p style={{ fontSize: "13px", color: "#15803d", fontWeight: "normal" }}>
                            Nivel: {s.level}% | {s.years_experience} años exp.
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* DECISION AND COMMENT SECTION */}
                <div className="modal-section" style={{ borderTop: "1px solid #e2e8f0", paddingTop: "20px" }}>
                  <h3>Decisión de la Solicitud</h3>

                  {selectedApplication.status === "applied" ? (
                    <>
                      <p style={{ fontSize: "14px", color: "#64748b", marginBottom: "10px" }}>
                        Escribe las observaciones o indicaciones necesarias. Este comentario es <strong>obligatorio</strong> para poder Aprobar o Rechazar la solicitud.
                      </p>
                      <textarea
                        placeholder="Escribe el comentario aquí..."
                        value={adminComment}
                        onChange={(e) => setAdminComment(e.target.value)}
                        rows={4}
                      />

                      <div className="modal-actions">
                        <button
                          className="approve-btn"
                          disabled={!adminComment.trim() || loadingAction}
                          onClick={() => handleStatus(selectedApplication.id, "approved")}
                        >
                          <CheckCircle size={18} />
                          Aprobar Postulación
                        </button>

                        <button
                          className="reject-btn"
                          disabled={!adminComment.trim() || loadingAction}
                          onClick={() => handleStatus(selectedApplication.id, "rejected")}
                        >
                          <XCircle size={18} />
                          Rechazar Postulación
                        </button>
                      </div>
                    </>
                  ) : (
                    <div className="modal-card" style={{ background: selectedApplication.status === "approved" ? "#f0fdf4" : "#fef2f2", borderColor: selectedApplication.status === "approved" ? "#bbf7d0" : "#fecaca" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: "bold", color: selectedApplication.status === "approved" ? "#166534" : "#991b1b" }}>
                        {selectedApplication.status === "approved" ? <CheckCircle size={18} /> : <XCircle size={18} />}
                        Postulación Evaluada: {statusLabels[selectedApplication.status]}
                      </div>
                      <p style={{ marginTop: "10px", fontWeight: "normal", color: "#475569" }}>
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
            initial={{ opacity: 0, y: -40, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -30, scale: 0.9 }}
            transition={{ duration: 0.25 }}
            style={{
              position: "fixed",
              top: "24px",
              right: "24px",
              zIndex: 99999,
              minWidth: "300px",
              padding: "16px 20px",
              borderRadius: "18px",
              display: "flex",
              alignItems: "center",
              gap: "12px",
              fontWeight: "600",
              boxShadow: "0 20px 45px rgba(15,23,42,0.15)",
              background: notification.type === "success" ? "#dcfce7" : notification.type === "warning" ? "#fef3c7" : "#fee2e2",
              color: notification.type === "success" ? "#166534" : notification.type === "warning" ? "#92400e" : "#991b1b",
              border: `1px solid ${notification.type === "success" ? "#bbf7d0" : notification.type === "warning" ? "#fde68a" : "#fecaca"}`
            }}
          >
            {notification.type === "success" ? (
              <CheckCircle size={20} />
            ) : notification.type === "error" ? (
              <XCircle size={20} />
            ) : (
              <Clock size={20} />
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
    </div>
  );
}

export default SolicitudesPage;