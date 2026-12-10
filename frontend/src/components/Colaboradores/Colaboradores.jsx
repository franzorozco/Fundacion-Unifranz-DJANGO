import React, { useCallback, useEffect, useMemo, useState } from "react";
import Sidebar from "../Sidebar";
import "./Colaboradores.css";
import { API_URL } from "../../services/api";
import LocationPicker from "../LocationPicker";
import ConfirmModal from "../ConfirmModal/ConfirmModal";
import { dischargeVolunteer } from "../../services/authService";
import {
  getCollaboratorsRosterHealth,
  scanCollaboratorsRoster,
  getCollaboratorMatches,
} from "../../services/agentService";
import {
  RosterHealthModal,
  CollaboratorMatchModal,
  NotifyCollaboratorModal,
} from "./ColaboradoresModals";
import {
  Search,
  User,
  Mail,
  Edit,
  Trash2,
  Eye,
  Save,
  MapPin,
  Phone,
  Calendar,
  ClipboardList,
  HandCoins,
  HandHelping,
  Clock,
  CheckCircle,
  Briefcase,
  Sparkles,
  Download,
  Bell,
  ShieldCheck,
} from "lucide-react";

function Colaboradores() {
  const [users, setUsers] = useState([]);
  const [skillsCatalog, setSkillsCatalog] = useState([]);
  const [allActivities, setAllActivities] = useState([]);
  const [allTasks, setAllTasks] = useState([]);
  const [loading, setLoading] = useState(true);

  // Search & Filtering
  const [search, setSearch] = useState("");
  const [selectedCity, setSelectedCity] = useState("");
  const [selectedSkill, setSelectedSkill] = useState("");
  const [statusPill, setStatusPill] = useState("all");
  const [orderBy, setOrderBy] = useState("name_asc");

  // Profile Modal
  const [profileUser, setProfileUser] = useState(null);
  const [isEditMode, setIsEditMode] = useState(false);
  const [activeTab, setActiveTab] = useState("activities");

  // AI & Action Modals
  const [rosterOpen, setRosterOpen] = useState(false);
  const [rosterData, setRosterData] = useState(null);
  const [rosterLoading, setRosterLoading] = useState(false);
  const [rosterScanning, setRosterScanning] = useState(false);

  const [matchOpen, setMatchOpen] = useState(false);
  const [matchData, setMatchData] = useState(null);
  const [matchLoading, setMatchLoading] = useState(false);
  const [matchTargetUserId, setMatchTargetUserId] = useState(null);
  const [invitingKey, setInvitingKey] = useState(null);
  const [invitedKeys, setInvitedKeys] = useState([]);

  const [notifyUser, setNotifyUser] = useState(null);
  const [sendingNotify, setSendingNotify] = useState(false);

  const [toastMsg, setToastMsg] = useState("");

  const [confirmState, setConfirmState] = useState({
    open: false,
    onConfirm: null,
    title: "",
    message: "",
    confirmText: "",
    variant: "warning",
    icon: undefined,
  });

  const showToast = useCallback((msg) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(""), 3200);
  }, []);

  const openConfirm = ({ title, message, confirmText, variant, icon, onConfirm }) => {
    setConfirmState({ open: true, title, message, confirmText, variant, icon, onConfirm });
  };
  const closeConfirm = () => setConfirmState((s) => ({ ...s, open: false, onConfirm: null }));

  // Forms
  const [profileForm, setProfileForm] = useState({
    first_name: "",
    last_name: "",
    email: "",
    username: "",
    telefono: "",
    fecha_nacimiento: "",
    direccion: "",
    bio: "",
    is_active_volunteer: true,
    is_verified: false,
  });

  const [volunteerForm, setVolunteerForm] = useState({
    experience_level: 1,
    is_available: true,
    available_hours_per_week: 0,
    ciudad: "",
    pais: "",
    lat: "",
    lng: "",
    max_distance_km: 10,
  });

  const [skillsList, setSkillsList] = useState([]);
  const [newSkill, setNewSkill] = useState({
    skill: "",
    level: 70,
    years_experience: 0,
    is_certified: false,
  });

  const [userDonations, setUserDonations] = useState([]);
  const [donationsLoading, setDonationsLoading] = useState(false);

  const token = localStorage.getItem("token");

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const headers = { Authorization: `Bearer ${token}` };
      const [usersRes, skillsRes, activitiesRes, tasksRes] = await Promise.all([
        fetch(`${API_URL}/api/users/?role=Voluntario`, { headers }),
        fetch(`${API_URL}/api/skills/`, { headers }),
        fetch(`${API_URL}/api/activity-volunteers/`, { headers }),
        fetch(`${API_URL}/api/tasks/`, { headers }),
      ]);

      const [usersData, skillsData, activitiesData, tasksData] = await Promise.all([
        usersRes.json(),
        skillsRes.json(),
        activitiesRes.json(),
        tasksRes.json(),
      ]);

      setUsers(Array.isArray(usersData) ? usersData : usersData.results || []);
      setSkillsCatalog(Array.isArray(skillsData) ? skillsData : skillsData.results || []);
      setAllActivities(Array.isArray(activitiesData) ? activitiesData : activitiesData.results || []);
      setAllTasks(Array.isArray(tasksData) ? tasksData : tasksData.results || []);
    } catch (error) {
      console.error("Error loading volunteers data", error);
      showToast("Error al cargar datos de colaboradores");
    } finally {
      setLoading(false);
    }
  }, [token, showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const loadUserDonations = async (userId) => {
    setDonationsLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/users/${userId}/donations/`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setUserDonations(Array.isArray(data) ? data : []);
      } else {
        setUserDonations([]);
      }
    } catch (err) {
      console.error("Error loading user donations", err);
      setUserDonations([]);
    } finally {
      setDonationsLoading(false);
    }
  };

  const openViewProfile = async (user, edit = false) => {
    setIsEditMode(edit);
    setActiveTab("activities");
    try {
      const res = await fetch(`${API_URL}/api/users/${user.id}/`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      setProfileUser(data);

      setProfileForm({
        first_name: data.first_name || "",
        last_name: data.last_name || "",
        email: data.email || "",
        username: data.username || "",
        telefono: data.telefono || "",
        fecha_nacimiento: data.fecha_nacimiento || "",
        direccion: data.direccion || "",
        bio: data.bio || "",
        is_active_volunteer: data.is_active_volunteer ?? true,
        is_verified: data.is_verified ?? false,
      });

      if (data.profile) {
        setVolunteerForm({
          experience_level: data.profile.experience_level || 1,
          is_available: data.profile.is_available ?? true,
          available_hours_per_week: data.profile.available_hours_per_week || 0,
          ciudad: data.profile.ciudad || "",
          pais: data.profile.pais || "",
          lat: data.profile.lat ?? "",
          lng: data.profile.lng ?? "",
          max_distance_km: data.profile.max_distance_km || 10,
        });
      } else {
        setVolunteerForm({
          experience_level: 1,
          is_available: true,
          available_hours_per_week: 0,
          ciudad: "",
          pais: "",
          lat: "",
          lng: "",
          max_distance_km: 10,
        });
      }

      setSkillsList(data.skills || []);
      loadUserDonations(user.id);
    } catch (err) {
      console.error("Error fetching user detail", err);
      showToast("No se pudo abrir la ficha del colaborador");
    }
  };

  const saveProfile = async () => {
    try {
      const payload = {
        first_name: profileForm.first_name,
        last_name: profileForm.last_name,
        email: profileForm.email,
        username: profileForm.username,
        telefono: profileForm.telefono,
        fecha_nacimiento: profileForm.fecha_nacimiento || null,
        direccion: profileForm.direccion,
        bio: profileForm.bio,
        is_active_volunteer: profileForm.is_active_volunteer,
        is_verified: profileForm.is_verified,
        profile: {
          experience_level: parseInt(volunteerForm.experience_level, 10) || 1,
          is_available: volunteerForm.is_available,
          available_hours_per_week: parseInt(volunteerForm.available_hours_per_week, 10) || 0,
          ciudad: volunteerForm.ciudad || "",
          pais: volunteerForm.pais || "",
          lat: volunteerForm.lat !== "" && volunteerForm.lat !== null ? parseFloat(volunteerForm.lat) : null,
          lng: volunteerForm.lng !== "" && volunteerForm.lng !== null ? parseFloat(volunteerForm.lng) : null,
          max_distance_km: parseFloat(volunteerForm.max_distance_km) || 10,
        },
        skills: skillsList.map((s) => ({
          skill: parseInt(s.skill_id || s.skill, 10),
          level: parseInt(s.level || 50, 10),
          years_experience: parseFloat(s.years_experience || 0),
          is_certified: Boolean(s.is_certified),
        })),
      };

      const res = await fetch(`${API_URL}/api/users/${profileUser.id}/`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        showToast("Error al guardar: " + (typeof data === "object" ? JSON.stringify(data) : String(data)));
        return;
      }

      setProfileUser(null);
      showToast("Perfil del colaborador actualizado correctamente");
      loadData();
    } catch (err) {
      console.error(err);
      showToast("Ocurrió un error al guardar los cambios del perfil");
    }
  };

  const addSkill = () => {
    if (!newSkill.skill) return;
    const targetSkillId = Number(newSkill.skill);
    const exists = skillsList.some((s) => Number(s.skill_id || s.skill) === targetSkillId);
    if (exists) {
      showToast("Este colaborador ya tiene esa habilidad");
      return;
    }

    const skillObj = skillsCatalog.find((s) => Number(s.id) === targetSkillId);
    setSkillsList([
      ...skillsList,
      {
        skill: targetSkillId,
        skill_id: targetSkillId,
        skill_name: skillObj ? skillObj.name : `Skill ${targetSkillId}`,
        level: parseInt(newSkill.level, 10) || 50,
        years_experience: parseFloat(newSkill.years_experience || 0),
        is_certified: Boolean(newSkill.is_certified),
      },
    ]);

    setNewSkill({
      skill: "",
      level: 70,
      years_experience: 0,
      is_certified: false,
    });
  };

  const deleteSkill = (index) => {
    setSkillsList(skillsList.filter((_, i) => i !== index));
  };

  const handleToggleAvailability = async (user) => {
    try {
      const res = await fetch(`${API_URL}/api/users/${user.id}/toggle-availability/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({}),
      });
      if (!res.ok) {
        showToast("No tienes permisos o falló el cambio de disponibilidad");
        return;
      }
      const data = await res.json();
      setUsers((prev) =>
        prev.map((u) =>
          u.id === user.id
            ? { ...u, profile: { ...(u.profile || {}), is_available: data.is_available } }
            : u
        )
      );
      showToast(data.is_available ? "Marcado como Disponible" : "Marcado como Ocupado");
    } catch (err) {
      console.error(err);
      showToast("Error al actualizar disponibilidad");
    }
  };

  const handleDeleteUser = (userId) => {
    openConfirm({
      title: "¿Dar de baja al colaborador?",
      message: "El colaborador perderá el rol de Voluntario, pasará a Invitado y recibirá una notificación.",
      confirmText: "Sí, dar de baja",
      variant: "danger",
      icon: "trash",
      onConfirm: async () => {
        closeConfirm();
        try {
          const res = await dischargeVolunteer(userId, token);
          if (res.ok) {
            showToast("Colaborador dado de baja operativamente");
            loadData();
          } else {
            const data = await res.json();
            showToast("Error: " + JSON.stringify(data));
          }
        } catch (err) {
          console.error(err);
          showToast("Error al dar de baja");
        }
      },
    });
  };

  // AI Roster Health
  const handleOpenRosterHealth = async () => {
    setRosterOpen(true);
    setRosterLoading(true);
    try {
      const data = await getCollaboratorsRosterHealth();
      setRosterData(data);
    } catch (err) {
      console.error(err);
      showToast("Error al consultar Agente de Roster");
    } finally {
      setRosterLoading(false);
    }
  };

  const handleScanRoster = async () => {
    setRosterScanning(true);
    try {
      const data = await scanCollaboratorsRoster();
      if (data?.roster) setRosterData(data.roster);
      showToast(`Escaneo completado: ${data?.alerts_created || 0} alerta(s) nueva(s)`);
    } catch (err) {
      console.error(err);
      showToast("Error al ejecutar escaneo proactivo");
    } finally {
      setRosterScanning(false);
    }
  };

  // AI Matchmaking for specific collaborator
  const handleOpenMatch = async (userId) => {
    setRosterOpen(false);
    setMatchOpen(true);
    setMatchLoading(true);
    setMatchTargetUserId(userId);
    setInvitedKeys([]);
    try {
      const data = await getCollaboratorMatches(userId);
      setMatchData(data);
    } catch (err) {
      console.error(err);
      showToast("Error al calcular oportunidades compatibles");
    } finally {
      setMatchLoading(false);
    }
  };

  const handleInviteOpportunity = async (opp) => {
    if (!matchTargetUserId) return;
    const key = `${opp.kind}-${opp.id}`;
    setInvitingKey(key);
    try {
      const endpoint =
        opp.kind === "task"
          ? `${API_URL}/api/tasks/${opp.id}/invite_volunteer/`
          : `${API_URL}/api/activities/${opp.id}/invite-volunteer/`;

      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ volunteer_id: matchTargetUserId }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || data.detail || "No se pudo enviar la invitación");
        return;
      }
      setInvitedKeys((prev) => [...prev, key]);
      showToast(`Invitación enviada a ${matchData?.collaborator_name || "colaborador"}`);
      loadData();
    } catch (err) {
      console.error(err);
      showToast("Error al invitar al colaborador");
    } finally {
      setInvitingKey(null);
    }
  };

  const handleSendNotification = async (userId, payload) => {
    setSendingNotify(true);
    try {
      const res = await fetch(`${API_URL}/api/users/${userId}/notify/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const data = await res.json();
        showToast(data.error || "No se pudo enviar la notificación");
        return;
      }
      setNotifyUser(null);
      showToast("Notificación enviada al colaborador");
    } catch (err) {
      console.error(err);
      showToast("Error al enviar notificación");
    } finally {
      setSendingNotify(false);
    }
  };

  const processedUsers = useMemo(() => {
    let filtered = Array.isArray(users) ? [...users] : [];

    if (statusPill === "available") {
      filtered = filtered.filter((u) => Boolean(u.profile?.is_available));
    } else if (statusPill === "busy") {
      filtered = filtered.filter((u) => !u.profile?.is_available);
    } else if (statusPill === "verified") {
      filtered = filtered.filter((u) => Boolean(u.is_verified));
    }

    if (search) {
      const q = search.toLowerCase();
      filtered = filtered.filter(
        (u) =>
          (u.username || "").toLowerCase().includes(q) ||
          (u.email || "").toLowerCase().includes(q) ||
          `${u.first_name || ""} ${u.last_name || ""}`.toLowerCase().includes(q)
      );
    }

    if (selectedCity) {
      filtered = filtered.filter((u) => u.profile?.ciudad === selectedCity);
    }

    if (selectedSkill) {
      const targetId = Number(selectedSkill);
      filtered = filtered.filter((u) =>
        u.skills?.some((s) => Number(s.skill_id || s.skill) === targetId)
      );
    }

    if (orderBy === "name_asc") {
      filtered.sort((a, b) => {
        const nameA = `${a.first_name || ""} ${a.last_name || ""}`.trim() || a.username;
        const nameB = `${b.first_name || ""} ${b.last_name || ""}`.trim() || b.username;
        return nameA.localeCompare(nameB);
      });
    } else if (orderBy === "hours_desc") {
      filtered.sort((a, b) => (b.profile?.total_hours || 0) - (a.profile?.total_hours || 0));
    } else if (orderBy === "id_desc") {
      filtered.sort((a, b) => b.id - a.id);
    }

    return filtered;
  }, [users, statusPill, search, selectedCity, selectedSkill, orderBy]);

  const handleExportCSV = () => {
    const headers = ["ID", "Nombre", "Email", "Telefono", "Ciudad", "Disponibilidad", "Horas", "Aportes", "Habilidades"];
    const rows = processedUsers.map((u) => {
      const fullName = `${u.first_name || ""} ${u.last_name || ""}`.trim() || u.username;
      const skillsStr = (u.skills || []).map((s) => s.skill_name || s.skill).join("; ");
      return [
        u.id,
        `"${fullName.replace(/"/g, '""')}"`,
        `"${(u.email || "").replace(/"/g, '""')}"`,
        `"${(u.telefono || "").replace(/"/g, '""')}"`,
        `"${(u.profile?.ciudad || "").replace(/"/g, '""')}"`,
        u.profile?.is_available ? "Disponible" : "Ocupado",
        u.profile?.total_hours || 0,
        u.donations_count || 0,
        `"${skillsStr.replace(/"/g, '""')}"`,
      ].join(",");
    });
    const csv = "\uFEFF" + [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `colaboradores_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const getInitials = (u) => {
    if (u.first_name || u.last_name) {
      return `${u.first_name?.[0] || ""}${u.last_name?.[0] || ""}`.toUpperCase();
    }
    return (u.username?.[0] || u.email?.[0] || "C").toUpperCase();
  };

  const totalCollaborators = users.length;
  const availableVolunteers = users.filter((u) => u.profile?.is_available).length;
  const totalHours = users.reduce((acc, u) => acc + (u.profile?.total_hours || 0), 0);
  const totalDonationsCount = users.reduce((acc, u) => acc + (u.donations_count || 0), 0);
  const cities = Array.from(new Set(users.map((u) => u.profile?.ciudad).filter(Boolean)));

  return (
    <div className="layout">
      <Sidebar />

      <div className="colaboradores-container">
        <div className="colab-header">
          <div>
            <h1>Administración de Colaboradores</h1>
            <p className="subtitle">
              Equipo activo de voluntarios, disponibilidad operativa, habilidades y asignación inteligente
            </p>
          </div>
          <div className="colab-header-actions">
            <button className="colab-btn ai" onClick={handleOpenRosterHealth}>
              <Sparkles size={15} /> Salud del Roster IA
            </button>
            <button className="colab-btn" onClick={handleExportCSV}>
              <Download size={15} /> Exportar CSV
            </button>
          </div>
        </div>

        <div className="colab-kpi-grid">
          <div className="colab-kpi-card">
            <div>
              <h3>Total Colaboradores</h3>
              <p className="stat-value">{totalCollaborators}</p>
            </div>
            <div className="colab-kpi-icon"><User size={18} /></div>
          </div>
          <div className="colab-kpi-card">
            <div>
              <h3>Disponibles</h3>
              <p className="stat-value">{availableVolunteers}</p>
            </div>
            <div className="colab-kpi-icon"><CheckCircle size={18} /></div>
          </div>
          <div className="colab-kpi-card">
            <div>
              <h3>Horas de Servicio</h3>
              <p className="stat-value">{totalHours} hrs</p>
            </div>
            <div className="colab-kpi-icon"><Clock size={18} /></div>
          </div>
          <div className="colab-kpi-card">
            <div>
              <h3>Total Aportes</h3>
              <p className="stat-value">{totalDonationsCount} reg</p>
            </div>
            <div className="colab-kpi-icon"><HandCoins size={18} /></div>
          </div>
        </div>

        <div className="colab-toolbar">
          <div className="colab-pills">
            <button className={`colab-pill ${statusPill === "all" ? "active" : ""}`} onClick={() => setStatusPill("all")}>
              Todos ({totalCollaborators})
            </button>
            <button className={`colab-pill ${statusPill === "available" ? "active" : ""}`} onClick={() => setStatusPill("available")}>
              Disponibles ({availableVolunteers})
            </button>
            <button className={`colab-pill ${statusPill === "busy" ? "active" : ""}`} onClick={() => setStatusPill("busy")}>
              Ocupados ({totalCollaborators - availableVolunteers})
            </button>
            <button className={`colab-pill ${statusPill === "verified" ? "active" : ""}`} onClick={() => setStatusPill("verified")}>
              Verificados ({users.filter((u) => u.is_verified).length})
            </button>
          </div>

          <div className="colab-filters-row">
            <div className="colab-search-wrap">
              <Search size={15} />
              <input
                placeholder="Buscar por nombre, email o usuario..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <select value={selectedCity} onChange={(e) => setSelectedCity(e.target.value)}>
              <option value="">Todas las ciudades</option>
              {cities.map((city) => (
                <option key={city} value={city}>{city}</option>
              ))}
            </select>

            <select value={selectedSkill} onChange={(e) => setSelectedSkill(e.target.value)}>
              <option value="">Todas las habilidades</option>
              {skillsCatalog.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>

            <select value={orderBy} onChange={(e) => setOrderBy(e.target.value)}>
              <option value="name_asc">Nombre A-Z</option>
              <option value="hours_desc">Más Horas Aportadas</option>
              <option value="id_desc">Últimos Registrados</option>
            </select>
          </div>
        </div>

        {loading ? (
          <div className="colab-table-wrap">
            <div className="colab-empty">Cargando lista de colaboradores...</div>
          </div>
        ) : (
          <div className="colab-table-wrap">
            <table className="colab-table">
              <thead>
                <tr>
                  <th>Colaborador</th>
                  <th>Ubicación</th>
                  <th>Habilidades</th>
                  <th>Horas / Aportes</th>
                  <th>Estado</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {processedUsers.map((u) => {
                  const fullName = `${u.first_name || ""} ${u.last_name || ""}`.trim() || u.username;
                  const isAvail = Boolean(u.profile?.is_available);
                  return (
                    <tr key={u.id}>
                      <td>
                        <div className="user-profile-col">
                          {u.profile_image ? (
                            <img src={u.profile_image} alt="" className="user-avatar" />
                          ) : (
                            <div className="user-avatar">{getInitials(u)}</div>
                          )}
                          <div className="user-details">
                            <span className="user-name">
                              {fullName}
                              {u.is_verified && <ShieldCheck size={14} color="#16a34a" title="Verificado" />}
                            </span>
                            <span className="user-email">{u.email}</span>
                          </div>
                        </div>
                      </td>
                      <td>
                        <div>{u.profile?.ciudad || "Sin ciudad"}</div>
                        <span style={{ fontSize: "0.75rem", color: "#64748b" }}>{u.profile?.pais || ""}</span>
                      </td>
                      <td>
                        {u.skills && u.skills.length > 0 ? (
                          <>
                            {u.skills.slice(0, 3).map((s, idx) => (
                              <span key={idx} className="skill-badge">
                                {s.skill_name || `Skill ${s.skill}`}
                                {s.is_certified ? " ✓" : ""}
                              </span>
                            ))}
                            {u.skills.length > 3 && (
                              <span style={{ fontSize: "0.74rem", color: "#475569", fontWeight: 600 }}>
                                +{u.skills.length - 3}
                              </span>
                            )}
                          </>
                        ) : (
                          <span style={{ fontSize: "0.76rem", color: "#94a3b8" }}>Sin declarar</span>
                        )}
                      </td>
                      <td>
                        <div style={{ fontWeight: 700, color: "#0f172a" }}>{u.profile?.total_hours || 0} hrs</div>
                        <div style={{ fontSize: "0.75rem", color: "#64748b" }}>{u.donations_count || 0} donaciones</div>
                      </td>
                      <td>
                        <button
                          type="button"
                          className={`status-toggle-btn ${isAvail ? "avail" : "busy"}`}
                          onClick={() => handleToggleAvailability(u)}
                          title="Clic para alternar disponibilidad"
                        >
                          {isAvail ? "Disponible" : "Ocupado"}
                        </button>
                      </td>
                      <td>
                        <div className="table-actions">
                          <button className="small-btn ai-small" onClick={() => handleOpenMatch(u.id)} title="Asignar con Match IA">
                            <Sparkles size={13} /> Asignar
                          </button>
                          <button className="small-btn" onClick={() => setNotifyUser(u)} title="Enviar notificación">
                            <Bell size={13} /> Avisar
                          </button>
                          <button className="small-btn" onClick={() => openViewProfile(u, false)}>
                            <Eye size={13} /> Ficha
                          </button>
                          <button className="small-btn" onClick={() => openViewProfile(u, true)}>
                            <Edit size={13} /> Editar
                          </button>
                          <button className="small-btn delete-small" onClick={() => handleDeleteUser(u.id)}>
                            <Trash2 size={13} /> Baja
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {processedUsers.length === 0 && (
              <div className="colab-empty">
                No se encontraron colaboradores con los filtros actuales.
              </div>
            )}
          </div>
        )}
      </div>

      {/* PROFILE / EDIT FLAT MODAL */}
      {profileUser && (
        <div className="modal-overlay" onClick={() => setProfileUser(null)}>
          <div
            className="modal"
            style={{ maxWidth: "1180px", width: "96%", padding: 0, display: "flex", flexDirection: "column", maxHeight: "90vh" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <div>
                <h2>Ficha de Colaborador: {profileForm.first_name || profileForm.username}</h2>
                <p style={{ margin: "2px 0 0", fontSize: "0.78rem", color: "#64748b" }}>
                  ID #{profileUser.id} · {profileForm.email}
                </p>
              </div>
              <button className="cancel-btn" onClick={() => setProfileUser(null)}>✕</button>
            </div>

            <div className="colab-modal-body-grid">
              {/* SECTION 1: PERSONAL */}
              <div className="colab-panel-card">
                <h3>Datos Personales</h3>
                <div className="colab-two-col">
                  <div className="colab-field">
                    <label>Nombres</label>
                    <input
                      value={profileForm.first_name}
                      disabled={!isEditMode}
                      onChange={(e) => setProfileForm({ ...profileForm, first_name: e.target.value })}
                    />
                  </div>
                  <div className="colab-field">
                    <label>Apellidos</label>
                    <input
                      value={profileForm.last_name}
                      disabled={!isEditMode}
                      onChange={(e) => setProfileForm({ ...profileForm, last_name: e.target.value })}
                    />
                  </div>
                </div>
                <div className="colab-field">
                  <label><Mail size={12} /> Correo Electrónico</label>
                  <input
                    type="email"
                    value={profileForm.email}
                    disabled={!isEditMode}
                    onChange={(e) => setProfileForm({ ...profileForm, email: e.target.value })}
                  />
                </div>
                <div className="colab-two-col">
                  <div className="colab-field">
                    <label><User size={12} /> Usuario</label>
                    <input
                      value={profileForm.username}
                      disabled={!isEditMode}
                      onChange={(e) => setProfileForm({ ...profileForm, username: e.target.value })}
                    />
                  </div>
                  <div className="colab-field">
                    <label><Phone size={12} /> Teléfono</label>
                    <input
                      value={profileForm.telefono}
                      disabled={!isEditMode}
                      onChange={(e) => setProfileForm({ ...profileForm, telefono: e.target.value })}
                    />
                  </div>
                </div>
                <div className="colab-two-col">
                  <div className="colab-field">
                    <label><Calendar size={12} /> Nacimiento</label>
                    <input
                      type="date"
                      value={profileForm.fecha_nacimiento}
                      disabled={!isEditMode}
                      onChange={(e) => setProfileForm({ ...profileForm, fecha_nacimiento: e.target.value })}
                    />
                  </div>
                  <div className="colab-field">
                    <label><MapPin size={12} /> Dirección</label>
                    <input
                      value={profileForm.direccion}
                      disabled={!isEditMode}
                      onChange={(e) => setProfileForm({ ...profileForm, direccion: e.target.value })}
                    />
                  </div>
                </div>
                <div className="colab-field">
                  <label>Biografía</label>
                  <textarea
                    rows="2"
                    value={profileForm.bio}
                    disabled={!isEditMode}
                    onChange={(e) => setProfileForm({ ...profileForm, bio: e.target.value })}
                  />
                </div>
                <div className="colab-check-row">
                  <label className={`colab-check-pill ${profileForm.is_active_volunteer ? "active" : ""}`}>
                    <input
                      type="checkbox"
                      disabled={!isEditMode}
                      checked={profileForm.is_active_volunteer}
                      onChange={(e) => setProfileForm({ ...profileForm, is_active_volunteer: e.target.checked })}
                    />
                    Activo
                  </label>
                  <label className={`colab-check-pill ${profileForm.is_verified ? "active" : ""}`}>
                    <input
                      type="checkbox"
                      disabled={!isEditMode}
                      checked={profileForm.is_verified}
                      onChange={(e) => setProfileForm({ ...profileForm, is_verified: e.target.checked })}
                    />
                    Verificado
                  </label>
                </div>
              </div>

              {/* SECTION 2: VOLUNTEERING & SKILLS */}
              <div className="colab-panel-card">
                <h3>Perfil Operativo y Habilidades</h3>
                <div className="colab-two-col">
                  <div className="colab-field">
                    <label><Briefcase size={12} /> Experiencia (1-5)</label>
                    <input
                      type="number"
                      min="1"
                      max="5"
                      value={volunteerForm.experience_level}
                      disabled={!isEditMode}
                      onChange={(e) => setVolunteerForm({ ...volunteerForm, experience_level: parseInt(e.target.value, 10) || 1 })}
                    />
                  </div>
                  <div className="colab-field">
                    <label><Clock size={12} /> Horas / Semana</label>
                    <input
                      type="number"
                      min="0"
                      value={volunteerForm.available_hours_per_week}
                      disabled={!isEditMode}
                      onChange={(e) => setVolunteerForm({ ...volunteerForm, available_hours_per_week: parseInt(e.target.value, 10) || 0 })}
                    />
                  </div>
                </div>
                <div className="colab-two-col">
                  <div className="colab-field">
                    <label>Ciudad</label>
                    <input
                      value={volunteerForm.ciudad}
                      disabled={!isEditMode}
                      onChange={(e) => setVolunteerForm({ ...volunteerForm, ciudad: e.target.value })}
                    />
                  </div>
                  <div className="colab-field">
                    <label>País</label>
                    <input
                      value={volunteerForm.pais}
                      disabled={!isEditMode}
                      onChange={(e) => setVolunteerForm({ ...volunteerForm, pais: e.target.value })}
                    />
                  </div>
                </div>

                {isEditMode && (
                  <div className="colab-field">
                    <label>Ubicación en Mapa (Radio {volunteerForm.max_distance_km} km)</label>
                    <LocationPicker
                      lat={volunteerForm.lat}
                      lng={volunteerForm.lng}
                      onChange={(loc) => {
                        setVolunteerForm((prev) => ({
                          ...prev,
                          lat: loc.lat,
                          lng: loc.lng,
                          ...(loc.ciudad && { ciudad: loc.ciudad }),
                        }));
                        if (loc.direccion) {
                          setProfileForm((prev) => ({ ...prev, direccion: loc.direccion }));
                        }
                      }}
                    />
                  </div>
                )}

                <label className={`colab-check-pill ${volunteerForm.is_available ? "active" : ""}`}>
                  <input
                    type="checkbox"
                    disabled={!isEditMode}
                    checked={volunteerForm.is_available}
                    onChange={(e) => setVolunteerForm({ ...volunteerForm, is_available: e.target.checked })}
                  />
                  Disponible para asignación
                </label>

                <h3 style={{ marginTop: "4px" }}>Habilidades</h3>
                {isEditMode && (
                  <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                    <select
                      value={newSkill.skill}
                      onChange={(e) => setNewSkill({ ...newSkill, skill: e.target.value })}
                      style={{ padding: "7px 10px", borderRadius: "6px", border: "1px solid #cbd5e1", fontSize: "0.84rem" }}
                    >
                      <option value="">Seleccionar habilidad...</option>
                      {skillsCatalog.map((s) => (
                        <option key={s.id} value={s.id}>{s.name}</option>
                      ))}
                    </select>
                    <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
                      <input
                        type="number"
                        min="1"
                        max="100"
                        placeholder="Nivel %"
                        value={newSkill.level}
                        onChange={(e) => setNewSkill({ ...newSkill, level: parseInt(e.target.value, 10) || 50 })}
                        style={{ width: "75px", padding: "6px 8px", borderRadius: "6px", border: "1px solid #cbd5e1", fontSize: "0.82rem" }}
                      />
                      <input
                        type="number"
                        min="0"
                        step="0.5"
                        placeholder="Años"
                        value={newSkill.years_experience}
                        onChange={(e) => setNewSkill({ ...newSkill, years_experience: parseFloat(e.target.value) || 0 })}
                        style={{ width: "70px", padding: "6px 8px", borderRadius: "6px", border: "1px solid #cbd5e1", fontSize: "0.82rem" }}
                      />
                      <label style={{ fontSize: "0.78rem", display: "flex", alignItems: "center", gap: "4px", cursor: "pointer" }}>
                        <input
                          type="checkbox"
                          checked={newSkill.is_certified}
                          onChange={(e) => setNewSkill({ ...newSkill, is_certified: e.target.checked })}
                        />
                        Cert.
                      </label>
                      <button type="button" className="colab-btn primary" onClick={addSkill} style={{ marginLeft: "auto" }}>
                        Añadir
                      </button>
                    </div>
                  </div>
                )}

                <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                  {skillsList.map((s, index) => (
                    <span key={index} className="skill-badge" style={{ padding: "4px 8px" }}>
                      {s.skill_name || `Skill ${s.skill_id || s.skill}`} ({s.level || 50}%)
                      {s.is_certified ? " · Cert." : ""}
                      {isEditMode && (
                        <button
                          type="button"
                          onClick={() => deleteSkill(index)}
                          style={{ border: "none", background: "transparent", cursor: "pointer", marginLeft: "4px", fontWeight: 700 }}
                        >
                          ✕
                        </button>
                      )}
                    </span>
                  ))}
                  {skillsList.length === 0 && (
                    <span style={{ fontSize: "0.8rem", color: "#64748b" }}>Sin habilidades configuradas.</span>
                  )}
                </div>
              </div>

              {/* SECTION 3: HISTORY & AVAILABILITY */}
              <div className="colab-panel-card">
                <div className="colab-tabs">
                  <button
                    className={`colab-tab-btn ${activeTab === "activities" ? "active" : ""}`}
                    onClick={() => setActiveTab("activities")}
                  >
                    <HandHelping size={13} /> Actividades ({allActivities.filter((a) => a.user?.id === profileUser.id).length})
                  </button>
                  <button
                    className={`colab-tab-btn ${activeTab === "tasks" ? "active" : ""}`}
                    onClick={() => setActiveTab("tasks")}
                  >
                    <ClipboardList size={13} /> Tareas ({allTasks.filter((t) => t.volunteers?.some((v) => v.volunteer === profileUser.id)).length})
                  </button>
                  <button
                    className={`colab-tab-btn ${activeTab === "donations" ? "active" : ""}`}
                    onClick={() => setActiveTab("donations")}
                  >
                    <HandCoins size={13} /> Aportes ({userDonations.length})
                  </button>
                  <button
                    className={`colab-tab-btn ${activeTab === "schedule" ? "active" : ""}`}
                    onClick={() => setActiveTab("schedule")}
                  >
                    <Clock size={13} /> Horarios ({profileUser.availability?.length || 0})
                  </button>
                </div>

                <div className="colab-history-list">
                  {activeTab === "activities" && (
                    <>
                      {allActivities
                        .filter((a) => a.user?.id === profileUser.id)
                        .map((a) => (
                          <div key={a.id} className="colab-history-item">
                            <div>
                              <strong style={{ fontSize: "0.84rem", color: "#0f172a" }}>
                                {a.activity?.title || "Actividad"}
                              </strong>
                              <div style={{ fontSize: "0.75rem", color: "#64748b" }}>
                                Postulado el {new Date(a.applied_at).toLocaleDateString()}
                              </div>
                            </div>
                            <span className="skill-badge">{String(a.status || "").toUpperCase()}</span>
                          </div>
                        ))}
                      {allActivities.filter((a) => a.user?.id === profileUser.id).length === 0 && (
                        <div className="colab-empty">Sin postulaciones a actividades de campaña.</div>
                      )}
                    </>
                  )}

                  {activeTab === "tasks" && (
                    <>
                      {allTasks
                        .filter((t) => t.volunteers?.some((v) => v.volunteer === profileUser.id))
                        .map((t) => {
                          const myAss = t.volunteers.find((v) => v.volunteer === profileUser.id);
                          return (
                            <div key={t.id} className="colab-history-item">
                              <div>
                                <strong style={{ fontSize: "0.84rem", color: "#0f172a" }}>{t.title}</strong>
                                <div style={{ fontSize: "0.75rem", color: "#64748b" }}>
                                  Prioridad: {(t.priority || "").toUpperCase()} ·{" "}
                                  {t.scheduled_date ? new Date(t.scheduled_date).toLocaleDateString() : "Sin fecha"}
                                </div>
                              </div>
                              <span className="skill-badge">{myAss ? myAss.status.toUpperCase() : "PENDIENTE"}</span>
                            </div>
                          );
                        })}
                      {allTasks.filter((t) => t.volunteers?.some((v) => v.volunteer === profileUser.id)).length === 0 && (
                        <div className="colab-empty">Sin tareas operativas asignadas.</div>
                      )}
                    </>
                  )}

                  {activeTab === "donations" && (
                    <>
                      {donationsLoading ? (
                        <div className="colab-empty">Cargando aportes...</div>
                      ) : userDonations.length > 0 ? (
                        userDonations.map((d) => (
                          <div key={d.id} className="colab-history-item">
                            <div>
                              <strong style={{ fontSize: "0.84rem", color: "#0f172a" }}>
                                Donación #{d.id} · {d.campaign_title || "Fundación"}
                              </strong>
                              <div style={{ fontSize: "0.75rem", color: "#64748b" }}>
                                {d.money_amount ? `Bs ${d.money_amount}` : `${d.items_count || 0} ítem(s) en especie`} ·{" "}
                                {new Date(d.created_at).toLocaleDateString()}
                              </div>
                            </div>
                            <span className="skill-badge">{String(d.status || "").toUpperCase()}</span>
                          </div>
                        ))
                      ) : (
                        <div className="colab-empty">Sin donaciones registradas.</div>
                      )}
                    </>
                  )}

                  {activeTab === "schedule" && (
                    <>
                      {profileUser.availability?.length > 0 ? (
                        profileUser.availability.map((av) => (
                          <div key={av.id} className="colab-history-item">
                            <strong style={{ fontSize: "0.84rem", color: "#0f172a" }}>{av.day_label || av.day}</strong>
                            <span className="skill-badge">{av.start_time} - {av.end_time}</span>
                          </div>
                        ))
                      ) : (
                        <div className="colab-empty">El colaborador no ha registrado franjas horarias.</div>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className="modal-footer">
              <button className="colab-btn" onClick={() => setProfileUser(null)}>Cerrar</button>
              {!isEditMode && (
                <button className="colab-btn" onClick={() => setIsEditMode(true)}>
                  <Edit size={14} /> Habilitar edición
                </button>
              )}
              {isEditMode && (
                <button className="colab-btn primary" onClick={saveProfile}>
                  <Save size={14} /> Guardar cambios
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <RosterHealthModal
        isOpen={rosterOpen}
        onClose={() => setRosterOpen(false)}
        data={rosterData}
        loading={rosterLoading}
        scanning={rosterScanning}
        onScan={handleScanRoster}
        onOpenMatchForUserId={handleOpenMatch}
      />

      <CollaboratorMatchModal
        isOpen={matchOpen}
        onClose={() => setMatchOpen(false)}
        matchData={matchData}
        loading={matchLoading}
        invitingKey={invitingKey}
        invitedKeys={invitedKeys}
        onInvite={handleInviteOpportunity}
      />

      <NotifyCollaboratorModal
        user={notifyUser}
        onClose={() => setNotifyUser(null)}
        onSend={handleSendNotification}
        sending={sendingNotify}
      />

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

      {toastMsg && <div className="colab-toast">{toastMsg}</div>}
    </div>
  );
}

export default Colaboradores;
