import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import Sidebar from "../Sidebar";
import CampaignForm from "./CampaignForm";
import ActivityMap from "../ActivityMap";
import "./Campaigns.css";
import CampaignAnnouncements from "./CampaignAnnouncements";
import "../Users.css";
import ActivityMapSelectable from "../ActivityMapSelectable";
import { API_URL, FRONTEND_URL } from "../../services/api";
import { getSkills } from "../../services/skillService";
import EventForm from "../EventForm";
import SkillsForm from "../SkillsForm";
import ConfirmModal from "../ConfirmModal/ConfirmModal";
import CampaignReportPreviewModal from "../ReportPreviewModal/CampaignReportPreviewModal";
import {
  CampaignIntelligenceModal,
  CampaignAgentsHubModal,
  ActivityVolunteerMatcherModal,
} from "./CampaignAgentsPanel";
import { getCampaignsHealth } from "../../services/agentService";
import { getCampaigns, deleteCampaign } from "../../services/campaignService";
import { getActivitiesByCampaign } from "../../services/campaignActivityService";
import QRCode from "react-qr-code";
import {
  Pencil,
  Trash2,
  MapPin,
  Building2,
  Eye,
  Plus,
  Search,
  CheckCircle,
  AlertCircle,
  Award,
  User,
  QrCode,
  FileDown,
  Sparkles,
  Users,
  Download,
} from "lucide-react";

const CAMPAIGN_STATUS_META = {
  draft: { label: "Borrador", cls: "pending" },
  active: { label: "Activa", cls: "accepted" },
  paused: { label: "Pausada", cls: "pending" },
  finished: { label: "Finalizada", cls: "rejected" },
};

const ACTIVITY_STATUS_META = {
  pending: { label: "Pendiente", cls: "pending" },
  in_progress: { label: "En progreso", cls: "accepted" },
  done: { label: "Completada", cls: "accepted" },
  cancelled: { label: "Cancelada", cls: "rejected" },
};

function Campaigns() {
  const location = useLocation();
  const token = localStorage.getItem("token");

  const [campaigns, setCampaigns] = useState([]);
  const [editing, setEditing] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);

  // Filtros
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [orderBy, setOrderBy] = useState("id_desc");

  // Skills y eventos
  const [skills, setSkills] = useState([]);
  const [availableSkills, setAvailableSkills] = useState([]);
  const [eventsModalOpen, setEventsModalOpen] = useState(false);
  const [activeModalTab, setActiveModalTab] = useState("events");
  const [selectedCampaign, setSelectedCampaign] = useState(null);
  const [activities, setActivities] = useState([]);
  const [locationModalOpen, setLocationModalOpen] = useState(false);
  const [selectedActivity, setSelectedActivity] = useState(null);
  const [createEventModalOpen, setCreateEventModalOpen] = useState(false);
  const [editSkillsModal, setEditSkillsModal] = useState(false);

  // QR asistencia y finalización
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [selectedQrToken, setSelectedQrToken] = useState(null);
  const [qrType, setQrType] = useState("attendance");

  // Agentes IA
  const [healthMap, setHealthMap] = useState({});
  const [aiCampaign, setAiCampaign] = useState(null);
  const [agentsHubOpen, setAgentsHubOpen] = useState(false);
  const [matcherActivity, setMatcherActivity] = useState(null);

  const [toast, setToast] = useState(null);
  const [confirmState, setConfirmState] = useState({ open: false, onConfirm: null, title: "", message: "" });
  const [locationForm, setLocationForm] = useState({
    address: "",
    city: "",
    country: "Bolivia",
    latitude: null,
    longitude: null,
  });

  const openConfirm = ({ title, message, confirmText, variant, icon, onConfirm }) => {
    setConfirmState({ open: true, title, message, confirmText, variant, icon, onConfirm });
  };
  const closeConfirm = () => setConfirmState((s) => ({ ...s, open: false, onConfirm: null }));

  const showToastMessage = useCallback((message, type = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  }, []);

  const loadCampaigns = useCallback(async () => {
    try {
      const res = await getCampaigns();
      const data = res.data;
      setCampaigns(Array.isArray(data) ? data : data.results || []);
      getCampaignsHealth()
        .then((hRes) => {
          const map = {};
          (hRes.campaigns || []).forEach((item) => {
            map[item.campaign_id] = item;
          });
          setHealthMap(map);
        })
        .catch(() => {});
    } catch (error) {
      console.error(error);
      showToastMessage("Error al cargar campañas", "error");
    }
  }, [showToastMessage]);

  useEffect(() => {
    loadCampaigns();
  }, [loadCampaigns]);

  useEffect(() => {
    const fetchSkills = async () => {
      try {
        const data = await getSkills(token);
        setAvailableSkills(data || []);
      } catch (error) {
        console.error(error);
      }
    };
    fetchSkills();
  }, [token]);

  // Pre-llenado desde promoción en /coordinator/help-requests
  useEffect(() => {
    if (location.state?.title) {
      const st = location.state;
      const itemsText = Array.isArray(st.items) && st.items.length
        ? `\nRecursos solicitados: ${st.items.map((i) => `${i.item_name} (x${i.quantity})`).join(", ")}.`
        : "";
      setEditing({
        title: st.title,
        description: `${st.description || ""}${itemsText}`.trim(),
        city: st.ciudad || "",
        country: "Bolivia",
        status: "active",
        priority: 2,
      });
      setModalOpen(true);
      window.history.replaceState({}, document.title);
    }
  }, [location.state]);

  const openEventsModal = async (campaign) => {
    try {
      setSelectedCampaign(campaign);
      const data = await getActivitiesByCampaign(campaign.id);
      setActivities(Array.isArray(data) ? data : data?.results || []);
      setActiveModalTab("events");
      setEventsModalOpen(true);
    } catch (error) {
      console.error(error);
      showToastMessage("Error al cargar eventos de la campaña", "error");
    }
  };

  const handleDelete = (id) => {
    openConfirm({
      title: "¿Eliminar campaña?",
      message: "Esta acción eliminará la campaña permanentemente y no se puede deshacer.",
      confirmText: "Sí, eliminar",
      variant: "danger",
      icon: "trash",
      onConfirm: async () => {
        closeConfirm();
        try {
          await deleteCampaign(id, token);
          showToastMessage("Campaña eliminada correctamente", "success");
          loadCampaigns();
        } catch (error) {
          console.error(error);
          showToastMessage("Error al eliminar campaña", "error");
        }
      },
    });
  };

  const handleDeleteActivity = (activity) => {
    openConfirm({
      title: "¿Eliminar actividad?",
      message: `Se eliminará la actividad "${activity.title}" de esta campaña.`,
      confirmText: "Eliminar",
      variant: "danger",
      onConfirm: async () => {
        closeConfirm();
        try {
          await fetch(`${API_URL}/api/activities/${activity.id}/`, {
            method: "DELETE",
            headers: { Authorization: `Bearer ${token}` },
          });
          showToastMessage("Actividad eliminada", "success");
          openEventsModal(selectedCampaign);
        } catch {
          showToastMessage("Error al eliminar actividad", "error");
        }
      },
    });
  };

  const openQrForActivity = (activity, type) => {
    const qrVal = type === "attendance" ? activity.attendance_token : activity.completion_token;
    setQrType(type);
    setSelectedQrToken(qrVal || null);
    setQrModalOpen(true);
  };

  const openCreate = () => {
    setEditing(null);
    setModalOpen(true);
  };

  const openEdit = (c) => {
    setEditing(c);
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setEditing(null);
  };

  const counts = useMemo(() => {
    return {
      all: campaigns.length,
      active: campaigns.filter((c) => c.status === "active").length,
      draft: campaigns.filter((c) => c.status === "draft").length,
      paused: campaigns.filter((c) => c.status === "paused").length,
      finished: campaigns.filter((c) => c.status === "finished").length,
      totalCollected: campaigns.reduce((acc, c) => acc + parseFloat(c.collected_amount || 0), 0),
      totalVolunteers: campaigns.reduce((acc, c) => acc + (c.total_volunteers || 0), 0),
    };
  }, [campaigns]);

  const processed = useMemo(() => {
    let data = [...campaigns];
    if (statusFilter !== "all") {
      data = data.filter((c) => c.status === statusFilter);
    }
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      data = data.filter(
        (c) =>
          (c.title || "").toLowerCase().includes(q) ||
          (c.city || "").toLowerCase().includes(q) ||
          (c.category || "").toLowerCase().includes(q)
      );
    }

    if (orderBy === "id_asc") data.sort((a, b) => a.id - b.id);
    if (orderBy === "id_desc") data.sort((a, b) => b.id - a.id);
    if (orderBy === "title_asc") data.sort((a, b) => (a.title || "").localeCompare(b.title || ""));
    if (orderBy === "title_desc") data.sort((a, b) => (b.title || "").localeCompare(a.title || ""));
    if (orderBy === "progress_desc") {
      data.sort((a, b) => {
        const pa = a.goal_amount ? a.collected_amount / a.goal_amount : 0;
        const pb = b.goal_amount ? b.collected_amount / b.goal_amount : 0;
        return pb - pa;
      });
    }
    return data;
  }, [campaigns, statusFilter, search, orderBy]);

  const handleExportCSV = () => {
    const rows = [
      ["ID", "Titulo", "Ciudad", "Estado", "Recaudado", "Meta", "Voluntarios", "Salud IA", "Coordinador"],
      ...processed.map((c) => [
        c.id,
        c.title,
        c.city || "",
        CAMPAIGN_STATUS_META[c.status]?.label || c.status,
        c.collected_amount || 0,
        c.goal_amount || 0,
        c.total_volunteers || 0,
        healthMap[c.id]?.level_label || "-",
        c.manager_detail?.username || "Sin asignar",
      ]),
    ];
    const csv = rows
      .map((r) => r.map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `campanas_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const renderPriorityBadge = (priority) => {
    const p = String(priority || "").toLowerCase();
    if (p === "high" || p === "3") return <span className="status rejected">Alta</span>;
    if (p === "medium" || p === "2") return <span className="status pending">Media</span>;
    return <span className="status accepted">Baja</span>;
  };

  return (
    <div className="layout">
      <Sidebar />

      <div className="campaigns-page-container">
        {/* HEADER */}
        <div className="camp-header">
          <div>
            <h1>Campañas Sociales</h1>
            <p className="subtitle">Gestión de campañas, actividades, QR de asistencia, ubicaciones y habilidades</p>
          </div>
          <div className="camp-header-actions">
            <button className="camp-btn accent" onClick={() => setAgentsHubOpen(true)}>
              <Sparkles size={15} /> Agentes IA
            </button>
            <button className="camp-btn" onClick={() => setReportModalOpen(true)}>
              <FileDown size={15} /> Reporte PDF
            </button>
            <button className="camp-btn" onClick={handleExportCSV}>
              <Download size={15} /> CSV
            </button>
            <button className="camp-btn primary" onClick={openCreate}>
              <Plus size={15} /> Nueva campaña
            </button>
          </div>
        </div>

        {/* KPI STRIP */}
        <div className="camp-kpi-grid">
          <div className="camp-kpi-card">
            <span>Total Campañas</span>
            <strong>{counts.all}</strong>
          </div>
          <div className="camp-kpi-card">
            <span>Activas</span>
            <strong>{counts.active}</strong>
          </div>
          <div className="camp-kpi-card">
            <span>Total Recaudado</span>
            <strong>{counts.totalCollected.toFixed(2)} Bs</strong>
          </div>
          <div className="camp-kpi-card">
            <span>Voluntarios Activos</span>
            <strong>{counts.totalVolunteers}</strong>
          </div>
        </div>

        {/* TOOLBAR */}
        <div className="toolbar-container" style={{ flexDirection: "column", alignItems: "stretch", gap: 10 }}>
          <div className="camp-filter-pills" style={{ marginBottom: 0 }}>
            {[
              ["all", `Todas (${counts.all})`],
              ["active", `Activas (${counts.active})`],
              ["draft", `Borradores (${counts.draft})`],
              ["paused", `Pausadas (${counts.paused})`],
              ["finished", `Finalizadas (${counts.finished})`],
            ].map(([key, label]) => (
              <button
                key={key}
                className={`camp-pill ${statusFilter === key ? "active" : ""}`}
                onClick={() => setStatusFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="filters-row" style={{ width: "100%", justifyContent: "space-between" }}>
            <div className="search-box-wrapper">
              <Search size={16} />
              <input
                placeholder="Buscar campaña por título, ciudad o categoría..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
              <select value={orderBy} onChange={(e) => setOrderBy(e.target.value)}>
                <option value="id_desc">Más recientes</option>
                <option value="id_asc">ID Ascendente</option>
                <option value="title_asc">Título A-Z</option>
                <option value="title_desc">Título Z-A</option>
                <option value="progress_desc">Mayor avance %</option>
              </select>
              <span className="results-indicator">{processed.length} resultados</span>
            </div>
          </div>
        </div>

        {/* TABLA */}
        <div className="users-table-container" style={{ overflowX: "auto" }}>
          <table className="users-table" style={{ minWidth: 920 }}>
            <thead>
              <tr>
                <th style={{ width: 64 }}>ID</th>
                <th style={{ width: 68 }}>Imagen</th>
                <th>Título</th>
                <th>Progreso Recaudado</th>
                <th>Voluntarios</th>
                <th>Estado</th>
                <th>Salud IA</th>
                <th>Prioridad</th>
                <th>Coordinador</th>
                <th style={{ width: 280 }}>Acciones</th>
              </tr>
            </thead>

            <tbody>
              {processed.map((c) => {
                const pct = c.goal_amount ? Math.round((c.collected_amount / c.goal_amount) * 100) : 0;
                const statusMeta = CAMPAIGN_STATUS_META[c.status] || { label: c.status, cls: "pending" };

                return (
                  <tr key={c.id}>
                    <td><strong>#{c.id}</strong></td>
                    <td>
                      <img
                        src={c.image || "/default-image.png"}
                        alt="campaign"
                        className="donation-img"
                        style={{ width: 38, height: 38, borderRadius: 8 }}
                        onError={(e) => {
                          e.target.src = "/default-image.png";
                        }}
                      />
                    </td>

                    <td>
                      <div className="donor-details">
                        <span className="donor-name">{c.title}</span>
                        <small
                          className="donor-email"
                          style={{
                            maxWidth: 230,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                            display: "block",
                          }}
                        >
                          {c.city ? `${c.city} · ` : ""}{c.description}
                        </small>
                      </div>
                    </td>

                    <td>
                      {c.goal_amount ? (
                        <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 130 }}>
                          <span className="money-col" style={{ fontSize: "0.8rem" }}>
                            {pct}% ({c.collected_amount} / {c.goal_amount} Bs)
                          </span>
                          <div style={{ width: "100%", background: "#e2e8f0", height: 6, borderRadius: 4, overflow: "hidden" }}>
                            <div
                              style={{
                                width: `${Math.min(pct, 100)}%`,
                                background: pct >= 100 ? "var(--success)" : "#0d9488",
                                height: "100%",
                              }}
                            />
                          </div>
                        </div>
                      ) : (
                        <span style={{ opacity: 0.5, fontSize: "0.8rem" }}>Sin meta</span>
                      )}
                    </td>

                    <td>
                      <span className="destination-badge" style={{ display: "inline-flex", gap: 4 }}>
                        <User size={12} /> {c.total_volunteers || 0}
                      </span>
                    </td>

                    <td>
                      <span className={`status ${statusMeta.cls}`}>{statusMeta.label}</span>
                    </td>

                    <td>
                      {healthMap[c.id] ? (
                        <button
                          type="button"
                          className={`cap-badge ${healthMap[c.id].level}`}
                          title="Abrir análisis de Salud y Planificador IA"
                          onClick={() => setAiCampaign(c)}
                        >
                          {healthMap[c.id].level_label}
                          {healthMap[c.id].risk_score != null ? ` (${Math.round(healthMap[c.id].risk_score)})` : ""}
                        </button>
                      ) : (
                        <span style={{ opacity: 0.45, fontSize: "0.8rem" }}>—</span>
                      )}
                    </td>

                    <td>{renderPriorityBadge(c.priority)}</td>

                    <td>
                      <span
                        style={{
                          fontSize: "0.82rem",
                          fontWeight: 500,
                          color: c.manager_detail ? "var(--text)" : "var(--text-light)",
                        }}
                      >
                        {c.manager_detail ? c.manager_detail.username : "Sin asignar"}
                      </span>
                    </td>

                    <td>
                      <div className="table-actions">
                        <button
                          className="small-btn"
                          onClick={() => setAiCampaign(c)}
                          title="Salud IA y Planificador"
                        >
                          <Sparkles size={13} /> IA
                        </button>
                        <button className="small-btn" onClick={() => openEventsModal(c)}>
                          <Eye size={13} /> Eventos
                        </button>
                        <button className="small-btn edit-small" onClick={() => openEdit(c)}>
                          <Pencil size={13} /> Editar
                        </button>
                        <button className="small-btn delete-small" onClick={() => handleDelete(c.id)}>
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {processed.length === 0 && (
            <div className="empty-state">
              <h3>No se encontraron campañas</h3>
              <p>Prueba cambiando los filtros o crea una nueva campaña.</p>
            </div>
          )}
        </div>
      </div>

      {/* MODAL CREAR / EDITAR CAMPAÑA */}
      {modalOpen && (
        <div className="modal-overlay" onClick={closeModal}>
          <div onClick={(e) => e.stopPropagation()} className="modal" style={{ width: 640 }}>
            <div className="modal-header" style={{ padding: "0 0 12px 0", marginBottom: 14 }}>
              <h3>{editing?.id ? "Editar Campaña" : "Crear Campaña"}</h3>
              <button onClick={closeModal} className="cancel-btn">✕</button>
            </div>

            <CampaignForm
              initialData={editing}
              onSuccess={() => {
                showToastMessage("Campaña guardada con éxito", "success");
                closeModal();
                loadCampaigns();
              }}
            />
          </div>
        </div>
      )}

      {/* MODAL LISTA DE EVENTOS Y COMUNICADOS */}
      {eventsModalOpen && (
        <div className="modal-overlay" onClick={() => setEventsModalOpen(false)}>
          <div className="cap-modal" onClick={(e) => e.stopPropagation()} style={{ width: 880 }}>
            <div className="cap-modal-header">
              <h3>Eventos de: {selectedCampaign?.title}</h3>
              <button className="cap-close-btn" onClick={() => setEventsModalOpen(false)}>✕</button>
            </div>

            <div className="cap-tabs">
              <button
                className={`cap-tab ${activeModalTab === "events" ? "active" : ""}`}
                onClick={() => setActiveModalTab("events")}
              >
                Eventos Planificados ({activities.length})
              </button>
              <button
                className={`cap-tab ${activeModalTab === "announcements" ? "active" : ""}`}
                onClick={() => setActiveModalTab("announcements")}
              >
                Comunicados de Campaña
              </button>
            </div>

            <div className="cap-body">
              {activeModalTab === "events" ? (
                <>
                  {activities.length === 0 ? (
                    <div className="cap-empty">No hay eventos planificados para esta campaña.</div>
                  ) : (
                    activities.map((a) => {
                      const actMeta = ACTIVITY_STATUS_META[a.status] || { label: a.status, cls: "pending" };
                      return (
                        <div key={a.id} className="cap-card">
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                              <h4 style={{ margin: 0 }}>{a.title}</h4>
                              <button
                                className="camp-btn"
                                style={{ padding: "4px 8px", fontSize: "0.74rem" }}
                                onClick={() => {
                                  setSelectedActivity(a);
                                  setCreateEventModalOpen(true);
                                }}
                              >
                                <Pencil size={12} /> Editar
                              </button>
                            </div>
                            <span className={`status ${actMeta.cls}`}>{actMeta.label}</span>
                          </div>

                          <p style={{ color: "#64748b", fontSize: "0.84rem", margin: "0 0 12px 0" }}>{a.description}</p>

                          <div className="camp-event-grid">
                            <div className="modal-card">
                              <strong>Ubicación</strong>
                              {a.location ? (
                                <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 4 }}>
                                  <span style={{ fontSize: "0.82rem" }}><MapPin size={13} /> {a.location.address}</span>
                                  <span style={{ fontSize: "0.82rem" }}><Building2 size={13} /> {a.location.city}, {a.location.country}</span>
                                  {a.location.latitude && a.location.longitude && (
                                    <div style={{ marginTop: 6, borderRadius: 6, overflow: "hidden" }}>
                                      <ActivityMap
                                        key={`${a.id}-${a.location.latitude}-${a.location.longitude}`}
                                        lat={a.location.latitude}
                                        lng={a.location.longitude}
                                      />
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <p style={{ fontSize: "0.8rem", color: "#64748b" }}>Sin ubicación configurada</p>
                              )}

                              <button
                                className="camp-btn"
                                style={{ marginTop: 10, width: "100%", justifyContent: "center" }}
                                onClick={() => {
                                  setSelectedActivity(a);
                                  setLocationForm({
                                    address: a.location?.address || "",
                                    city: a.location?.city || "",
                                    country: a.location?.country || "Bolivia",
                                    latitude: a.location?.latitude || null,
                                    longitude: a.location?.longitude || null,
                                  });
                                  setLocationModalOpen(true);
                                }}
                              >
                                <MapPin size={13} /> Configurar Ubicación
                              </button>
                            </div>

                            <div className="modal-card" style={{ display: "flex", flexDirection: "column" }}>
                              <strong>Habilidades Requeridas</strong>
                              <div style={{ flex: 1, marginTop: 4 }}>
                                {a.skill_requirements?.length > 0 ? (
                                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                                    {a.skill_requirements.map((req, idx) => {
                                      const name = availableSkills.find((s) => s.id === req.skill)?.name || `Skill #${req.skill}`;
                                      return (
                                        <span key={idx} className="destination-badge" style={{ fontSize: "0.76rem" }}>
                                          <Award size={11} /> {name} ({req.required_level}%){req.is_mandatory ? " *" : ""}
                                        </span>
                                      );
                                    })}
                                  </div>
                                ) : (
                                  <p style={{ fontSize: "0.8rem", color: "#64748b" }}>Abierta a todo voluntario.</p>
                                )}
                              </div>

                              <button
                                className="camp-btn"
                                style={{ marginTop: 10, width: "100%", justifyContent: "center" }}
                                onClick={() => {
                                  setSelectedActivity(a);
                                  setSkills(
                                    (a.skill_requirements || []).map((s) => ({
                                      skill_id: s.skill,
                                      required_level: s.required_level,
                                      is_mandatory: s.is_mandatory,
                                    }))
                                  );
                                  setEditSkillsModal(true);
                                }}
                              >
                                <Award size={13} /> Requisitos Habilidades
                              </button>
                            </div>
                          </div>

                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
                            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                              <button className="camp-btn" onClick={() => setMatcherActivity(a)}>
                                <Users size={13} /> Sugerir Voluntarios IA
                              </button>
                              <button className="camp-btn" onClick={() => openQrForActivity(a, "attendance")}>
                                <QrCode size={13} /> QR Llegada
                              </button>
                              <button className="camp-btn" onClick={() => openQrForActivity(a, "completion")}>
                                <QrCode size={13} /> QR Salida
                              </button>
                            </div>

                            <button
                              className="small-btn delete-small"
                              onClick={() => handleDeleteActivity(a)}
                            >
                              <Trash2 size={12} /> Eliminar
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </>
              ) : (
                <CampaignAnnouncements campaignId={selectedCampaign?.id} />
              )}
            </div>

            {activeModalTab === "events" && (
              <div className="modal-footer" style={{ justifyContent: "space-between" }}>
                <span style={{ fontSize: "0.82rem", color: "#64748b" }}>{activities.length} evento(s)</span>
                <button
                  className="primary-btn"
                  onClick={() => {
                    setSelectedActivity(null);
                    setCreateEventModalOpen(true);
                  }}
                >
                  <Plus size={15} /> Agregar Evento
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL CONFIGURAR UBICACIÓN */}
      {locationModalOpen && (
        <div className="modal-overlay" onClick={() => setLocationModalOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ width: 680 }}>
            <div className="modal-header" style={{ padding: "0 0 12px 0", marginBottom: 12 }}>
              <h3>Editar ubicación del evento</h3>
              <button onClick={() => setLocationModalOpen(false)}>✕</button>
            </div>

            <div className="camp-location-grid">
              <div className="form-group" style={{ margin: 0 }}>
                <label>Dirección</label>
                <input
                  placeholder="Ej. Av. Arce #2130"
                  value={locationForm.address}
                  onChange={(e) => setLocationForm({ ...locationForm, address: e.target.value })}
                />
              </div>
              <div className="form-group" style={{ margin: 0 }}>
                <label>Ciudad</label>
                <input
                  placeholder="Ej. La Paz"
                  value={locationForm.city}
                  onChange={(e) => setLocationForm({ ...locationForm, city: e.target.value })}
                />
              </div>
              <div className="form-group" style={{ margin: 0 }}>
                <label>País</label>
                <input
                  placeholder="Ej. Bolivia"
                  value={locationForm.country}
                  onChange={(e) => setLocationForm({ ...locationForm, country: e.target.value })}
                />
              </div>
            </div>

            <div style={{ height: 280, borderRadius: 8, overflow: "hidden", border: "1px solid #e2e8f0" }}>
              <ActivityMapSelectable
                key={selectedActivity?.id}
                initialLat={locationForm.latitude}
                initialLng={locationForm.longitude}
                editable={true}
                onSelect={(pos) =>
                  setLocationForm({ ...locationForm, latitude: pos.lat, longitude: pos.lng })
                }
              />
            </div>

            <div className="modal-actions">
              <button className="cancel-btn" onClick={() => setLocationModalOpen(false)}>Cancelar</button>
              <button
                className="primary-btn"
                onClick={async () => {
                  try {
                    await fetch(`${API_URL}/api/activities/${selectedActivity.id}/location/`, {
                      method: "PUT",
                      headers: {
                        "Content-Type": "application/json",
                        Authorization: `Bearer ${token}`,
                      },
                      body: JSON.stringify(locationForm),
                    });
                    showToastMessage("Ubicación guardada con éxito", "success");
                    setLocationModalOpen(false);
                    openEventsModal(selectedCampaign);
                  } catch {
                    showToastMessage("Error al guardar ubicación", "error");
                  }
                }}
              >
                Guardar ubicación
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL CONFIGURAR SKILLS */}
      {editSkillsModal && (
        <div className="modal-overlay" onClick={() => setEditSkillsModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ width: 500 }}>
            <div className="modal-header" style={{ padding: "0 0 12px 0", marginBottom: 12 }}>
              <h3>Habilidades requeridas</h3>
              <button onClick={() => setEditSkillsModal(false)}>✕</button>
            </div>

            <div style={{ maxHeight: 300, overflowY: "auto" }}>
              <SkillsForm value={skills} onChange={setSkills} />
            </div>

            <div className="modal-actions">
              <button className="cancel-btn" onClick={() => setEditSkillsModal(false)}>Cancelar</button>
              <button
                className="primary-btn"
                onClick={async () => {
                  try {
                    await fetch(`${API_URL}/api/activities/${selectedActivity.id}/skills/`, {
                      method: "POST",
                      headers: {
                        "Content-Type": "application/json",
                        Authorization: `Bearer ${token}`,
                      },
                      body: JSON.stringify({ skills }),
                    });
                    showToastMessage("Habilidades actualizadas con éxito", "success");
                    setEditSkillsModal(false);
                    openEventsModal(selectedCampaign);
                  } catch {
                    showToastMessage("Error al guardar habilidades", "error");
                  }
                }}
              >
                Guardar skills
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL AGREGAR / EDITAR EVENTO */}
      {createEventModalOpen && (
        <div className="modal-overlay" onClick={() => setCreateEventModalOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ width: 680 }}>
            <div className="modal-header" style={{ padding: "0 0 12px 0", marginBottom: 14 }}>
              <h3>{selectedActivity ? "Editar evento" : "Crear evento"}</h3>
              <button onClick={() => setCreateEventModalOpen(false)}>✕</button>
            </div>

            <EventForm
              campaign={selectedCampaign}
              initialData={selectedActivity}
              onClose={() => {
                setCreateEventModalOpen(false);
                openEventsModal(selectedCampaign);
              }}
            />
          </div>
        </div>
      )}

      {/* MODAL QR LLEGADA / SALIDA */}
      {qrModalOpen && (
        <div className="modal-overlay" onClick={() => setQrModalOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ width: 380, textAlign: "center" }}>
            <div className="modal-header" style={{ padding: "0 0 12px 0", marginBottom: 12 }}>
              <h3>{qrType === "attendance" ? "Código QR de Llegada" : "Código QR de Salida"}</h3>
              <button onClick={() => setQrModalOpen(false)}>✕</button>
            </div>
            <p style={{ color: "#64748b", fontSize: "0.82rem", margin: "0 0 14px" }}>
              {qrType === "attendance"
                ? "Escanea al llegar para registrar asistencia."
                : "Escanea al terminar para registrar salida y sumar horas."}
            </p>

            <div style={{ background: "#ffffff", padding: 12, display: "inline-block", borderRadius: 8, border: "1px solid #e2e8f0" }}>
              {selectedQrToken ? (
                <QRCode value={`${FRONTEND_URL}/${qrType === "attendance" ? "attend" : "complete"}/${selectedQrToken}`} size={220} />
              ) : (
                <p>Token no disponible</p>
              )}
            </div>

            <div className="modal-actions">
              <button className="primary-btn" style={{ width: "100%" }} onClick={() => setQrModalOpen(false)}>
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div className={`toast-notification ${toast.type}`}>
          {toast.type === "success" ? (
            <CheckCircle size={18} style={{ color: "var(--success)" }} />
          ) : (
            <AlertCircle size={18} style={{ color: "var(--secondary)" }} />
          )}
          <span>{toast.message}</span>
        </div>
      )}

      <ConfirmModal
        isOpen={confirmState.open}
        title={confirmState.title}
        message={confirmState.message}
        confirmText={confirmState.confirmText}
        variant={confirmState.variant}
        icon={confirmState.icon}
        onConfirm={confirmState.onConfirm}
        onCancel={closeConfirm}
      />

      {reportModalOpen && (
        <CampaignReportPreviewModal
          onClose={() => setReportModalOpen(false)}
          data={{ campaigns }}
        />
      )}

      {aiCampaign && (
        <CampaignIntelligenceModal
          campaign={aiCampaign}
          onClose={() => setAiCampaign(null)}
          onDataChanged={() => {
            loadCampaigns();
            if (selectedCampaign && selectedCampaign.id === aiCampaign.id) {
              openEventsModal(selectedCampaign);
            }
          }}
          showToast={showToastMessage}
        />
      )}

      {agentsHubOpen && (
        <CampaignAgentsHubModal
          onClose={() => setAgentsHubOpen(false)}
          onDataChanged={loadCampaigns}
          showToast={showToastMessage}
        />
      )}

      {matcherActivity && (
        <ActivityVolunteerMatcherModal
          activity={matcherActivity}
          onClose={() => setMatcherActivity(null)}
          showToast={showToastMessage}
        />
      )}
    </div>
  );
}

export default Campaigns;
