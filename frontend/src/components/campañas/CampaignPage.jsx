import { useEffect, useState } from "react";
import React from "react";
import Sidebar from "../Sidebar";
import CampaignForm from "./CampaignForm";
import ActivityMap from "../ActivityMap";
import "./Campaigns.css";
import CampaignAnnouncements from "./CampaignAnnouncements";
import "../Users.css"; // Heredamos los estilos generales premium
import ActivityMapSelectable from "../ActivityMapSelectable";
import { getRoles } from "../../services/roleService";
import { API_URL, FRONTEND_URL } from "../../services/api";
import { getSkills } from "../../services/skillService";
import EventForm from "../EventForm";
import SkillsForm from "../SkillsForm";
import ConfirmModal from "../ConfirmModal/ConfirmModal";
import CampaignReportPreviewModal from "../ReportPreviewModal/CampaignReportPreviewModal";
import {
  getCampaigns,
  createCampaign,
  updateCampaign,
  deleteCampaign,
} from "../../services/campaignService";

import {
  ListChecks,
  Pencil,
  Trash2,
  MapPin,
  Building2,
  Globe,
  Eye,
  Plus,
  Search,
  CheckCircle,
  AlertCircle,
  Award,
  Calendar,
  X,
  Target,
  User,
  QrCode,
  FileDown
} from "lucide-react";

import QRCode from "react-qr-code";

import {
  getActivitiesByCampaign
} from "../../services/campaignActivityService";

function Campaigns() {
  const [campaigns, setCampaigns] = useState([]);
  const [form, setForm] = useState({
    title: "",
    description: "",
    start_date: "",
    end_date: "",
    goal: "",
    status: "active",
  });

  const [editing, setEditing] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [orderBy, setOrderBy] = useState("id_asc");

  const [skills, setSkills] = useState([]);
  const [availableSkills, setAvailableSkills] = useState([]);

  const token = localStorage.getItem("token");
  const [eventsModalOpen, setEventsModalOpen] = useState(false);
  const [activeModalTab, setActiveModalTab] = useState("events");
  const [selectedCampaign, setSelectedCampaign] = useState(null);
  const [activities, setActivities] = useState([]);
  const [locationModalOpen, setLocationModalOpen] = useState(false);
  const [selectedActivity, setSelectedActivity] = useState(null);

  const [createEventModalOpen, setCreateEventModalOpen] = useState(false);
  const [editSkillsModal, setEditSkillsModal] = useState(false);
  const [toast, setToast] = useState(null);

  const [confirmState, setConfirmState] = useState({ open: false, onConfirm: null, title: "", message: "" });

  const openConfirm = ({ title, message, confirmText, variant, icon, onConfirm }) => {
    setConfirmState({ open: true, title, message, confirmText, variant, icon, onConfirm });
  };
  const closeConfirm = () => setConfirmState(s => ({ ...s, open: false, onConfirm: null }));

  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [selectedQrToken, setSelectedQrToken] = useState(null);
  const [qrType, setQrType] = useState("attendance"); // "attendance" or "completion"

  const [locationForm, setLocationForm] = useState({
    address: "",
    city: "",
    country: "Bolivia",
    latitude: null,
    longitude: null,
  });

  const showToastMessage = (message, type = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  /* ---------------- LOAD ---------------- */
  const loadCampaigns = async () => {
    try {
      const res = await getCampaigns();
      const data = res.data;
      setCampaigns(Array.isArray(data) ? data : data.results || []);
    } catch (error) {
      console.error(error);
      showToastMessage("Error al cargar campañas", "error");
    }
  };

  const openEventsModal = async (campaign) => {
    try {
      setSelectedCampaign(campaign);
      const data = await getActivitiesByCampaign(campaign.id);
      setActivities(data);
      setActiveModalTab("events");
      setEventsModalOpen(true);
    } catch (error) {
      console.error(error);
      showToastMessage("Error al cargar eventos de la campaña", "error");
    }
  };

  useEffect(() => {
    loadCampaigns();
  }, []);

  /* ---------------- FILTROS ---------------- */
  const getProcessed = () => {
    let data = [...campaigns];

    if (search) {
      data = data.filter((c) =>
        c.title.toLowerCase().includes(search.toLowerCase())
      );
    }

    if (orderBy === "id_asc") data.sort((a, b) => a.id - b.id);
    if (orderBy === "id_desc") data.sort((a, b) => b.id - a.id);
    if (orderBy === "title_asc")
      data.sort((a, b) => a.title.localeCompare(b.title));
    if (orderBy === "title_desc")
      data.sort((a, b) => b.title.localeCompare(a.title));

    return data;
  };

  const processed = getProcessed();

  /* ---------------- FORM ---------------- */
  const handleChange = (field, value) => {
    setForm({ ...form, [field]: value });
  };

  const handleSubmit = async () => {
    try {
      let res;
      if (editing) {
        res = await updateCampaign(editing.id, form, token);
      } else {
        res = await createCampaign(form, token);
      }

      if (res.error) {
        showToastMessage("Error al guardar campaña", "error");
        return;
      }

      showToastMessage(
        `Campaña ${editing ? "actualizada" : "creada"} correctamente`,
        "success"
      );
      closeModal();
      loadCampaigns();
    } catch (error) {
      console.error(error);
      showToastMessage("Error al procesar la campaña", "error");
    }
  };

  /* ---------------- DELETE ---------------- */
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

  /* ---------------- MODAL ---------------- */
  const openCreate = () => {
    setEditing(null);
    setForm({
      title: "",
      description: "",
      start_date: "",
      end_date: "",
      goal: "",
      status: "active",
    });
    setModalOpen(true);
  };

  const openEdit = (c) => {
    setEditing(c);
    setForm(c);
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setEditing(null);
  };

  useEffect(() => {
    const fetchSkills = async () => {
      try {
        const data = await getSkills(token);
        setAvailableSkills(data);
      } catch (error) {
        console.error(error);
      }
    };
    fetchSkills();
  }, []);

  return (
    <div className="layout">
      <Sidebar />

      <div className="users-container">
        {/* HEADER */}
        <div className="users-header">
          <div>
            <h1>Campañas Sociales</h1>
            <p className="subtitle">Gestión de campañas, asignación de actividades, ubicaciones y habilidades</p>
          </div>
          <div style={{display: "flex", gap: "10px"}}>
            <button className="secondary-btn" style={{display: "flex", alignItems: "center", gap: "8px", background: "#fdf2f8", color: "#ec4899", border: "1px solid #ec4899", padding: "10px 16px", borderRadius: "10px", fontWeight: "600", cursor: "pointer"}} onClick={() => setReportModalOpen(true)}>
              <FileDown size={16} />
              Generar Reporte
            </button>
            <button className="primary-btn" onClick={openCreate}>
              <Plus size={16} />
              Nueva campaña
            </button>
          </div>
        </div>

        {/* TOOLBAR */}
        <div className="toolbar-container">
          <div className="filters-row">
            <div className="search-box-wrapper">
              <Search size={18} />
              <input
                placeholder="Buscar campaña..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <select value={orderBy} onChange={(e) => setOrderBy(e.target.value)}>
              <option value="id_asc">ID Ascendente</option>
              <option value="id_desc">ID Descendente</option>
              <option value="title_asc">Título A-Z</option>
              <option value="title_desc">Título Z-A</option>
            </select>
          </div>

          <span className="results-indicator">
            {processed.length} resultados
          </span>
        </div>

        {/* TABLA */}
        <div className="users-table-container">
          <table className="users-table">
            <thead>
              <tr>
                <th style={{ width: "80px" }}>ID</th>
                <th style={{ width: "80px" }}>Imagen</th>
                <th>Título</th>
                <th>Progreso Recaudado</th>
                <th>Voluntarios</th>
                <th>Estado</th>
                <th>Prioridad</th>
                <th style={{ width: "150px" }}>Coordinador</th>
                <th style={{ width: "320px" }}>Acciones</th>
              </tr>
            </thead>

            <tbody>
              {processed.map((c) => {
                const pct = c.goal_amount
                  ? Math.round((c.collected_amount / c.goal_amount) * 100)
                  : 0;

                return (
                  <tr key={c.id}>
                    <td><strong>#{c.id}</strong></td>
                    <td>
                      <img
                        src={c.image || "/default-image.png"}
                        alt="campaign"
                        className="donation-img"
                        style={{ width: "42px", height: "42px", borderRadius: "10px" }}
                        onError={(e) => {
                          e.target.src = "/default-image.png";
                        }}
                      />
                    </td>

                    <td>
                      <div className="donor-details">
                        <span className="donor-name">{c.title}</span>
                        <small className="donor-email" style={{ maxWidth: "250px", overflow: "hidden", textOverflow: "ellipsis", display: "-webkit-box", WebkitLineClamp: 1, WebkitBoxOrient: "vertical" }}>
                          {c.description}
                        </small>
                      </div>
                    </td>

                    <td>
                      {c.goal_amount ? (
                        <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                          <span className="money-col" style={{ fontSize: "0.85rem" }}>
                            {pct}% ({c.collected_amount} / {c.goal_amount} Bs)
                          </span>
                          <div style={{ width: "100%", background: "#e2e8f0", height: "6px", borderRadius: "4px", overflow: "hidden" }}>
                            <div style={{ width: `${Math.min(pct, 100)}%`, background: pct >= 100 ? "var(--success)" : "var(--primary)", height: "100%" }}></div>
                          </div>
                        </div>
                      ) : (
                        <span style={{ opacity: 0.5, fontSize: "0.85rem" }}>Sin meta monetaria</span>
                      )}
                    </td>

                    <td>
                      <span className="destination-badge" style={{ display: "inline-flex", gap: "4px" }}>
                        <User size={12} /> {c.total_volunteers || 0}
                      </span>
                    </td>

                    <td>
                      <span className={`status ${c.status === "active" ? "accepted" : "rejected"}`}>
                        {c.status === "active" ? "Activo" : "Inactivo"}
                      </span>
                    </td>

                    <td>
                      <span className={`status ${c.priority === "high" ? "rejected" : c.priority === "medium" ? "pending" : "accepted"}`}>
                        {c.priority === "high" ? "Alta" : c.priority === "medium" ? "Media" : "Baja"}
                      </span>
                    </td>

                    <td>
                      <span style={{ fontSize: "0.85rem", fontWeight: "500", color: c.manager_detail ? "var(--text)" : "var(--text-light)", fontStyle: c.manager_detail ? "normal" : "italic" }}>
                        {c.manager_detail ? c.manager_detail.username : "Sin asignar"}
                      </span>
                    </td>

                    <td>
                      <div className="table-actions">
                        <button
                          className="small-btn"
                          onClick={() => openEventsModal(c)}
                        >
                          <Eye size={14} />
                          Eventos
                        </button>

                        <button
                          className="small-btn edit-small"
                          onClick={() => openEdit(c)}
                        >
                          <Pencil size={14} />
                          Editar
                        </button>

                        <button
                          className="small-btn delete-small"
                          onClick={() => handleDelete(c.id)}
                        >
                          <Trash2 size={14} />
                          Eliminar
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
              <p>Puedes crear tu primera campaña social usando el botón superior.</p>
            </div>
          )}
        </div>
      </div>

      {/* MODAL CREAR / EDITAR CAMPAÑA */}
      {modalOpen && (
        <div className="modal-overlay" onClick={closeModal}>
          <div onClick={(e) => e.stopPropagation()} className="modal" style={{ width: "650px", maxWidth: "90%", maxHeight: "90vh", display: "flex", flexDirection: "column", overflowY: "auto" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
              <h3 style={{ margin: 0 }}>{editing ? "Editar Campaña" : "Crear Campaña"}</h3>
              <button onClick={closeModal} className="cancel-btn" style={{ background: "transparent", border: "none", fontSize: "1.2rem", cursor: "pointer" }}>✕</button>
            </div>

            <div style={{ flex: 1, overflow: "visible", display: "flex", flexDirection: "column" }}>
              <CampaignForm
                initialData={editing}
                onSuccess={() => {
                  showToastMessage(`Campaña guardada con éxito`, "success");
                  closeModal();
                  loadCampaigns();
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* MODAL LISTA DE EVENTOS */}
      {eventsModalOpen && (
        <div className="modal-overlay" onClick={() => setEventsModalOpen(false)}>
          <div className="modal large" onClick={(e) => e.stopPropagation()} style={{ width: "900px", maxWidth: "95%", height: "85vh", display: "flex", flexDirection: "column", borderRadius: "24px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px" }}>
              <h2 style={{ margin: 0 }}>Eventos de: {selectedCampaign?.title}</h2>
              <button onClick={() => setEventsModalOpen(false)} style={{ background: "transparent", border: "none", fontSize: "1.2rem", cursor: "pointer" }}>✕</button>
            </div>

            {/* Tab navigation inside events modal */}
            <div style={{ display: "flex", gap: "12px", borderBottom: "1px solid var(--border)", paddingBottom: "12px", marginBottom: "20px" }}>
              <button
                onClick={() => setActiveModalTab("events")}
                style={{
                  padding: "8px 16px",
                  borderRadius: "8px",
                  border: "none",
                  fontWeight: "600",
                  fontSize: "0.9rem",
                  cursor: "pointer",
                  background: activeModalTab === "events" ? "rgba(6, 182, 212, 0.15)" : "transparent",
                  color: activeModalTab === "events" ? "var(--primary)" : "var(--text-light)"
                }}
              >
                Eventos Planificados
              </button>
              <button
                onClick={() => setActiveModalTab("announcements")}
                style={{
                  padding: "8px 16px",
                  borderRadius: "8px",
                  border: "none",
                  fontWeight: "600",
                  fontSize: "0.9rem",
                  cursor: "pointer",
                  background: activeModalTab === "announcements" ? "rgba(6, 182, 212, 0.15)" : "transparent",
                  color: activeModalTab === "announcements" ? "var(--primary)" : "var(--text-light)"
                }}
              >
                Comunicados de Campaña
              </button>
            </div>

            {activeModalTab === "events" ? (
              <>
                <div style={{ flex: 1, overflowY: "auto", paddingRight: "8px", display: "flex", flexDirection: "column", gap: "16px" }}>
                  {activities.length === 0 ? (
                    <div style={{ textAlign: "center", padding: "40px 20px", background: "#f8fafc", borderRadius: "12px", border: "1px dashed var(--border)" }}>
                      <p style={{ color: "var(--text-light)", fontStyle: "italic", margin: 0 }}>No hay eventos planificados para esta campaña.</p>
                    </div>
                  ) : (
                    activities.map((a) => (
                      <div key={a.id} className="event-card" style={{ background: "white", border: "1px solid var(--border)", borderRadius: "16px", padding: "20px" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "12px" }}>
                          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                            <h3 style={{ margin: 0, color: "var(--text)", fontSize: "1.1rem" }}>{a.title}</h3>
                            <button
                              className="small-btn edit-small"
                              style={{ padding: "4px 8px", minHeight: "auto", display: "inline-flex", gap: "4px", fontSize: "0.75rem" }}
                              onClick={() => {
                                setSelectedActivity(a);
                                setCreateEventModalOpen(true);
                              }}
                            >
                              <Pencil size={12} /> Editar
                            </button>
                          </div>
                          <span className={`status ${a.status === "active" ? "accepted" : "rejected"}`}>
                            {a.status === "active" ? "Activo" : "Finalizado"}
                          </span>
                        </div>

                        <p style={{ color: "var(--text-light)", fontSize: "0.92rem", margin: "0 0 16px 0" }}>{a.description}</p>

                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "16px" }}>
                          {/* UBICACIÓN */}
                          <div className="location-box" style={{ margin: 0, padding: "14px", borderLeftWidth: "4px" }}>
                            <h4 style={{ margin: "0 0 8px 0", fontSize: "0.85rem", textTransform: "uppercase", color: "var(--text-light)" }}>Ubicación</h4>
                            {a.location ? (
                              <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                                <p style={{ fontSize: "0.85rem" }}><MapPin size={14} style={{ color: "var(--primary)" }} /> {a.location.address}</p>
                                <p style={{ fontSize: "0.85rem" }}><Building2 size={14} style={{ color: "var(--primary)" }} /> {a.location.city}, {a.location.country}</p>
                                
                                {a.location.latitude && a.location.longitude && (
                                  <div style={{ marginTop: "10px", borderRadius: "8px", overflow: "hidden" }}>
                                    <ActivityMap
                                      key={`${a.id}-${a.location.latitude}-${a.location.longitude}`}
                                      lat={a.location.latitude}
                                      lng={a.location.longitude}
                                    />
                                  </div>
                                )}
                              </div>
                            ) : (
                              <p style={{ color: "var(--secondary)", fontSize: "0.85rem", fontStyle: "italic", margin: 0 }}>Sin ubicación configurada</p>
                            )}

                            <button
                              className="small-btn"
                              style={{ marginTop: "12px", width: "100%", justifyContent: "center" }}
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
                              <MapPin size={14} /> Editar Ubicación
                            </button>
                          </div>

                          {/* HABILIDADES REQUERIDAS */}
                          <div className="location-box" style={{ margin: 0, padding: "14px", borderLeft: "4px solid var(--primary)", display: "flex", flexDirection: "column" }}>
                            <h4 style={{ margin: "0 0 8px 0", fontSize: "0.85rem", textTransform: "uppercase", color: "var(--text-light)" }}>Habilidades Requeridas</h4>
                            
                            <div style={{ flex: 1 }}>
                              {a.skill_requirements && a.skill_requirements.length > 0 ? (
                                <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                                  {a.skill_requirements.map((req, idx) => {
                                    const name = availableSkills.find(s => s.id === req.skill)?.name || `Skill #${req.skill}`;
                                    return (
                                      <span key={idx} className="destination-badge" style={{ fontSize: "0.8rem", background: req.is_mandatory ? "rgba(239, 68, 68, 0.05)" : "#f1f5f9", color: req.is_mandatory ? "var(--secondary)" : "#475569" }}>
                                        <Award size={12} /> {name} (Nivel {req.required_level}) {req.is_mandatory && " *"}
                                      </span>
                                    );
                                  })}
                                </div>
                              ) : (
                                <p style={{ color: "var(--text-light)", fontSize: "0.85rem", fontStyle: "italic", margin: 0 }}>Cualquier voluntario puede participar.</p>
                              )}
                            </div>

                            <button
                              className="small-btn"
                              style={{ marginTop: "12px", width: "100%", justifyContent: "center" }}
                              onClick={() => {
                                setSelectedActivity(a);
                                setSkills(
                                  (a.skill_requirements || []).map(s => ({
                                    skill_id: s.skill,
                                    required_level: s.required_level,
                                    is_mandatory: s.is_mandatory
                                  }))
                                );
                                setEditSkillsModal(true);
                              }}
                            >
                              <Award size={14} /> Requisitos Habilidades
                            </button>
                          </div>
                        </div>

                        <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", marginTop: "14px" }}>
                          <button
                            className="small-btn delete-small"
                            onClick={async () => {
                              if (window.confirm("¿Seguro que deseas eliminar este evento?")) {
                                try {
                                  await fetch(`${API_URL}/api/activities/${a.id}/`, {
                                    method: "DELETE",
                                    headers: { Authorization: `Bearer ${token}` }
                                  });
                                  showToastMessage("Evento eliminado", "success");
                                  openEventsModal(selectedCampaign);
                                } catch (e) {
                                  showToastMessage("Error al eliminar evento", "error");
                                }
                              }
                            }}
                          >
                            <Trash2 size={12} /> Eliminar
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <div style={{ marginTop: "20px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontSize: "0.85rem", color: "var(--text-light)" }}>{activities.length} eventos planificados</span>
                  <button
                    className="primary-btn"
                    onClick={() => {
                      setSelectedActivity(null);
                      setCreateEventModalOpen(true);
                    }}
                  >
                    <Plus size={16} /> Agregar Evento
                  </button>
                </div>
              </>
            ) : (
              <div style={{ flex: 1, overflowY: "auto", paddingRight: "8px" }}>
                <CampaignAnnouncements campaignId={selectedCampaign?.id} />
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL CONFIGURAR UBICACIÓN */}
      {locationModalOpen && (
        <div className="modal-overlay" onClick={() => setLocationModalOpen(false)}>
          <div className="modal large" onClick={(e) => e.stopPropagation()} style={{ width: "700px", maxWidth: "90%", display: "flex", flexDirection: "column" }}>
            <h2>Editar ubicación del evento</h2>

            <div className="location-form" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "12px", marginBottom: "16px" }}>
              <div className="form-group" style={{ margin: 0 }}>
                <label>Dirección</label>
                <input
                  placeholder="Ej. Av. Arce #2130"
                  value={locationForm.address}
                  onChange={(e) =>
                    setLocationForm({ ...locationForm, address: e.target.value })
                  }
                />
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label>Ciudad</label>
                <input
                  placeholder="Ej. La Paz"
                  value={locationForm.city}
                  onChange={(e) =>
                    setLocationForm({ ...locationForm, city: e.target.value })
                  }
                />
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label>País</label>
                <input
                  placeholder="Ej. Bolivia"
                  value={locationForm.country}
                  onChange={(e) =>
                    setLocationForm({ ...locationForm, country: e.target.value })
                  }
                />
              </div>
            </div>

            {/* MAP SELECTOR */}
            <div style={{ height: "300px", borderRadius: "12px", overflow: "hidden", marginBottom: "20px" }}>
              <ActivityMapSelectable
                key={selectedActivity?.id}
                initialLat={locationForm.latitude}
                initialLng={locationForm.longitude}
                editable={true}
                onSelect={(pos) =>
                  setLocationForm({
                    ...locationForm,
                    latitude: pos.lat,
                    longitude: pos.lng,
                  })
                }
              />
            </div>

            <div className="modal-actions">
              <button className="cancel-btn" onClick={() => setLocationModalOpen(false)}>
                Cancelar
              </button>
              <button
                className="primary-btn"
                onClick={async () => {
                  try {
                    await fetch(
                      `${API_URL}/api/activities/${selectedActivity.id}/location/`,
                      {
                        method: "PUT",
                        headers: {
                          "Content-Type": "application/json",
                          Authorization: `Bearer ${token}`,
                        },
                        body: JSON.stringify(locationForm),
                      }
                    );
                    showToastMessage("Ubicación guardada con éxito", "success");
                    setLocationModalOpen(false);
                    openEventsModal(selectedCampaign);
                  } catch (e) {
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
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ width: "500px", maxWidth: "90%" }}>
            <h2>Configurar habilidades para el evento</h2>

            <div style={{ margin: "20px 0", maxHeight: "300px", overflowY: "auto" }}>
              <SkillsForm value={skills} onChange={setSkills} />
            </div>

            <div className="modal-actions">
              <button className="cancel-btn" onClick={() => setEditSkillsModal(false)}>
                Cancelar
              </button>
              <button
                className="primary-btn"
                onClick={async () => {
                  try {
                    await fetch(
                      `${API_URL}/api/activities/${selectedActivity.id}/skills/`,
                      {
                        method: "POST",
                        headers: {
                          "Content-Type": "application/json",
                          Authorization: `Bearer ${token}`,
                        },
                        body: JSON.stringify({
                          skills: skills
                        }),
                      }
                    );
                    showToastMessage("Habilidades actualizadas con éxito", "success");
                    setEditSkillsModal(false);
                    openEventsModal(selectedCampaign);
                  } catch (e) {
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
          <div className="modal large" onClick={(e) => e.stopPropagation()} style={{ width: "700px", maxWidth: "90%" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px" }}>
              <h2 style={{ margin: 0 }}>{selectedActivity ? "Editar evento" : "Crear evento"}</h2>
              <button onClick={() => setCreateEventModalOpen(false)} style={{ background: "transparent", border: "none", fontSize: "1.2rem", cursor: "pointer" }}>✕</button>
            </div>

            <EventForm
              campaign={selectedCampaign}
              initialData={selectedActivity}
              onClose={() => {
                showToastMessage(selectedActivity ? "Evento actualizado correctamente" : "Evento creado correctamente", "success");
                setCreateEventModalOpen(false);
                openEventsModal(selectedCampaign);
              }}
            />
          </div>
        </div>
      )}

      {/* MODAL QR */}
      {qrModalOpen && (
        <div className="modal-overlay" onClick={() => setQrModalOpen(false)}>
          <div className="modal" onClick={e => e.stopPropagation()} style={{ width: '400px', textAlign: 'center', borderRadius: '16px' }}>
            <h2 style={{ marginBottom: '10px' }}>
              {qrType === "attendance" ? "Código QR de LLegada" : "Código QR de Salida"}
            </h2>
            <p style={{ color: 'var(--text-light)', marginBottom: '24px' }}>
              {qrType === "attendance" 
                ? "Pide a los voluntarios que escaneen este código al llegar para registrar su asistencia."
                : "Pide a los voluntarios que escaneen este código al terminar para registrar su salida y sumar sus horas."}
            </p>
            
            <div style={{ background: 'white', padding: '16px', display: 'inline-block', borderRadius: '12px', border: '1px solid #e2e8f0' }}>
              {selectedQrToken ? (
                 <QRCode value={`${FRONTEND_URL}/${qrType === "attendance" ? "attend" : "complete"}/${selectedQrToken}`} size={250} />
              ) : (
                 <p>Error generando token</p>
              )}
            </div>
            
            <div style={{ marginTop: '30px' }}>
              <button className="primary-btn" style={{ width: '100%', justifyContent: 'center' }} onClick={() => setQrModalOpen(false)}>
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div className={`toast-notification ${toast.type}`}>
          {toast.type === "success" ? <CheckCircle size={18} style={{ color: "var(--success)" }} /> : <AlertCircle size={18} style={{ color: "var(--secondary)" }} />}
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
    </div>
  );
}

export default Campaigns;