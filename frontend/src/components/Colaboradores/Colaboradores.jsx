import React, { useEffect, useState } from "react";
import Sidebar from "../Sidebar";
import "./Colaboradores.css";
import { API_URL } from "../../services/api";
import LocationPicker from "../LocationPicker";
import ConfirmModal from "../ConfirmModal/ConfirmModal";
import {
  Search,
  Filter,
  User,
  Mail,
  Edit,
  Trash2,
  Eye,
  Save,
  X,
  Shield,
  Award,
  MapPin,
  Phone,
  Calendar,
  ClipboardList,
  HandCoins,
  HandHelping,
  Clock,
  CheckCircle,
  XCircle,
  Briefcase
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
  const [availabilityFilter, setAvailabilityFilter] = useState("");
  const [orderBy, setOrderBy] = useState("name_asc");

  // Modals & Details
  const [profileUser, setProfileUser] = useState(null);
  const [isEditMode, setIsEditMode] = useState(false);
  const [activeTab, setActiveTab] = useState("activities");

  const [confirmState, setConfirmState] = useState({
    open: false,
    onConfirm: null,
    title: "",
    message: "",
    confirmText: "",
    variant: "warning",
    icon: undefined
  });

  const openConfirm = ({ title, message, confirmText, variant, icon, onConfirm }) => {
    setConfirmState({ open: true, title, message, confirmText, variant, icon, onConfirm });
  };
  const closeConfirm = () => setConfirmState(s => ({ ...s, open: false, onConfirm: null }));

  // Forms for editing
  const [profileForm, setProfileForm] = useState({
    email: "",
    username: "",
    telefono: "",
    fecha_nacimiento: "",
    direccion: "",
    bio: "",
    is_active_volunteer: true,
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
    level: 50,
    years_experience: 0,
    is_certified: false,
  });

  // Donations specific to selected volunteer
  const [userDonations, setUserDonations] = useState([]);
  const [donationsLoading, setDonationsLoading] = useState(false);

  const token = localStorage.getItem("token");

  // Data fetching
  const loadData = async () => {
    setLoading(true);
    try {
      const headers = { Authorization: `Bearer ${token}` };

      // Load volunteers
      const usersRes = await fetch(`${API_URL}/api/users/?role=Voluntario`, { headers });
      const usersData = await usersRes.json();
      setUsers(usersData.results || usersData);

      // Load skills
      const skillsRes = await fetch(`${API_URL}/api/skills/`, { headers });
      const skillsData = await skillsRes.json();
      setSkillsCatalog(skillsData.results || skillsData);

      // Load campaign activity volunteer logs
      const activitiesRes = await fetch(`${API_URL}/api/activity-volunteers/`, { headers });
      const activitiesData = await activitiesRes.json();
      setAllActivities(activitiesData.results || activitiesData);

      // Load tasks
      const tasksRes = await fetch(`${API_URL}/api/tasks/`, { headers });
      const tasksData = await tasksRes.json();
      setAllTasks(tasksData.results || tasksData);

    } catch (error) {
      console.error("Error loading volunteers data", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const loadUserDonations = async (userId) => {
    setDonationsLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/users/${userId}/donations/`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.ok ? await res.json() : [];
        setUserDonations(data);
      }
    } catch (err) {
      console.error("Error loading user donations", err);
    } finally {
      setDonationsLoading(false);
    }
  };

  const openViewProfile = async (user, edit = false) => {
    setIsEditMode(edit);
    setActiveTab("activities");
    try {
      const res = await fetch(`${API_URL}/api/users/${user.id}/`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      setProfileUser(data);

      setProfileForm({
        email: data.email || "",
        username: data.username || "",
        telefono: data.telefono || "",
        fecha_nacimiento: data.fecha_nacimiento || "",
        direccion: data.direccion || "",
        bio: data.bio || "",
        is_active_volunteer: data.is_active_volunteer ?? true,
      });

      if (data.profile) {
        setVolunteerForm({
          experience_level: data.profile.experience_level || 1,
          is_available: data.profile.is_available ?? true,
          available_hours_per_week: data.profile.available_hours_per_week || 0,
          ciudad: data.profile.ciudad || "",
          pais: data.profile.pais || "",
          lat: data.profile.lat || "",
          lng: data.profile.lng || "",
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
    }
  };

  const saveProfile = async () => {
    try {
      let payload = {
        email: profileForm.email,
        username: profileForm.username,
        telefono: profileForm.telefono,
        fecha_nacimiento: profileForm.fecha_nacimiento || null,
        direccion: profileForm.direccion,
        bio: profileForm.bio,
        is_active_volunteer: profileForm.is_active_volunteer,
        profile: {
          experience_level: parseInt(volunteerForm.experience_level),
          is_available: volunteerForm.is_available,
          available_hours_per_week: parseInt(volunteerForm.available_hours_per_week),
          ciudad: volunteerForm.ciudad,
          pais: volunteerForm.pais,
          lat: volunteerForm.lat ? parseFloat(volunteerForm.lat) : null,
          lng: volunteerForm.lng ? parseFloat(volunteerForm.lng) : null,
          max_distance_km: parseFloat(volunteerForm.max_distance_km) || 10
        },
        skills: skillsList.map(s => ({
          skill: parseInt(s.skill_id || s.skill),
          level: parseInt(s.level || 50),
          years_experience: parseFloat(s.years_experience || 0),
          is_certified: s.is_certified || false
        }))
      };

      const res = await fetch(`${API_URL}/api/users/${profileUser.id}/`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });

      const data = await res.json();

      if (!res.ok) {
        openConfirm({
          title: "Error al guardar",
          message: typeof data === 'object' ? JSON.stringify(data) : String(data),
          confirmText: "Entendido",
          variant: "danger",
          showCancel: false,
          onConfirm: closeConfirm,
        });
        return;
      }

      openConfirm({
        title: "Éxito",
        message: "Información del colaborador actualizada correctamente ✅",
        confirmText: "Aceptar",
        variant: "success",
        showCancel: false,
        onConfirm: () => {
          closeConfirm();
          setProfileUser(null);
          loadData();
        }
      });
    } catch (err) {
      console.error(err);
      openConfirm({
        title: "Error",
        message: "Ocurrió un error al guardar los cambios del perfil.",
        confirmText: "Aceptar",
        variant: "danger",
        showCancel: false,
        onConfirm: closeConfirm
      });
    }
  };

  const addSkill = () => {
    if (!newSkill.skill) return;
    const exists = skillsList.some(s => (s.skill_id || s.skill) == newSkill.skill);
    if (exists) {
      openConfirm({
        title: "Habilidad duplicada",
        message: "Este colaborador ya cuenta con esa habilidad agregada.",
        confirmText: "Entendido",
        variant: "warning",
        showCancel: false,
        onConfirm: closeConfirm
      });
      return;
    }

    const skillObj = skillsCatalog.find(s => s.id == newSkill.skill);
    setSkillsList([
      ...skillsList,
      {
        skill: parseInt(newSkill.skill),
        skill_id: parseInt(newSkill.skill),
        skill_name: skillObj ? skillObj.name : `Skill ID: ${newSkill.skill}`,
        level: parseInt(newSkill.level),
        years_experience: parseFloat(newSkill.years_experience || 0),
        is_certified: newSkill.is_certified
      }
    ]);

    setNewSkill({
      skill: "",
      level: 50,
      years_experience: 0,
      is_certified: false
    });
  };

  const deleteSkill = (index) => {
    const updated = skillsList.filter((_, i) => i !== index);
    setSkillsList(updated);
  };

  const handleDeleteUser = (userId) => {
    openConfirm({
      title: "¿Eliminar cuenta de colaborador?",
      message: "Esta acción dará de baja definitiva al colaborador. No se puede deshacer.",
      confirmText: "Sí, eliminar definitivamente",
      variant: "danger",
      icon: "trash",
      onConfirm: async () => {
        closeConfirm();
        try {
          const res = await fetch(`${API_URL}/api/users/${userId}/`, {
            method: "DELETE",
            headers: { Authorization: `Bearer ${token}` }
          });
          if (res.ok) {
            loadData();
          } else {
            const data = await res.json();
            alert("Error: " + JSON.stringify(data));
          }
        } catch (err) {
          console.error(err);
        }
      }
    });
  };

  const getProcessedUsers = () => {
    let filtered = Array.isArray(users) ? [...users] : [];

    if (search) {
      const q = search.toLowerCase();
      filtered = filtered.filter(
        (u) =>
          u.username.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q) ||
          `${u.first_name || ""} ${u.last_name || ""}`.toLowerCase().includes(q)
      );
    }

    if (selectedCity) {
      filtered = filtered.filter((u) => u.profile?.ciudad === selectedCity);
    }

    if (availabilityFilter) {
      const reqAvailable = availabilityFilter === "disponible";
      filtered = filtered.filter((u) => (u.profile?.is_available ?? false) === reqAvailable);
    }

    if (selectedSkill) {
      filtered = filtered.filter((u) =>
        u.skills?.some(s => (s.skill_id || s.skill) == selectedSkill)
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
  };

  const getInitials = (u) => {
    if (u.first_name || u.last_name) {
      return `${u.first_name?.[0] || ""}${u.last_name?.[0] || ""}`.toUpperCase();
    }
    return (u.username?.[0] || u.email?.[0] || "C").toUpperCase();
  };

  // Metrics
  const processedUsers = getProcessedUsers();
  const totalCollaborators = users.length;
  const availableVolunteers = users.filter((u) => u.profile?.is_available).length;
  const totalHours = users.reduce((acc, u) => acc + (u.profile?.total_hours || 0), 0);
  const totalDonationsCount = users.reduce((acc, u) => acc + (u.donations?.length || 0), 0);

  // Filter options lists
  const cities = Array.from(new Set(users.map(u => u.profile?.ciudad).filter(Boolean)));

  return (
    <div className="layout">
      <Sidebar />

      <div className="colaboradores-container">
        {/* HEADER */}
        <div className="colaboradores-header">
          <div>
            <h1>Administración de Colaboradores</h1>
            <p className="subtitle">
              Gestiona a los voluntarios activos, su disponibilidad, habilidades y aportes (donaciones)
            </p>
          </div>
        </div>

        {/* METRICS */}
        <div className="stats-grid">
          <div className="stat-card total">
            <div className="stat-info">
              <h3>Total Colaboradores</h3>
              <p className="stat-value">{totalCollaborators}</p>
            </div>
            <div className="stat-icon-box">
              <User size={24} />
            </div>
          </div>
          <div className="stat-card available">
            <div className="stat-info">
              <h3>Voluntarios Disponibles</h3>
              <p className="stat-value">{availableVolunteers}</p>
            </div>
            <div className="stat-icon-box">
              <CheckCircle size={24} />
            </div>
          </div>
          <div className="stat-card hours">
            <div className="stat-info">
              <h3>Horas de Servicio</h3>
              <p className="stat-value">{totalHours} hrs</p>
            </div>
            <div className="stat-icon-box">
              <Clock size={24} />
            </div>
          </div>
          <div className="stat-card donations">
            <div className="stat-info">
              <h3>Total Aportes</h3>
              <p className="stat-value">{totalDonationsCount} reg</p>
            </div>
            <div className="stat-icon-box">
              <HandCoins size={24} />
            </div>
          </div>
        </div>

        {/* TOOLBAR */}
        <div className="toolbar-container">
          <div className="filters-row">
            <div className="search-box-wrapper">
              <Search size={18} />
              <input
                placeholder="Buscar por nombre, email o username..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <select value={selectedCity} onChange={(e) => setSelectedCity(e.target.value)}>
              <option value="">Todas las ciudades</option>
              {cities.map((city) => (
                <option key={city} value={city}>
                  {city}
                </option>
              ))}
            </select>

            <select value={availabilityFilter} onChange={(e) => setAvailabilityFilter(e.target.value)}>
              <option value="">Todos los estados</option>
              <option value="disponible">Disponibles</option>
              <option value="ocupado">No disponibles</option>
            </select>

            <select value={selectedSkill} onChange={(e) => setSelectedSkill(e.target.value)}>
              <option value="">Todas las habilidades</option>
              {skillsCatalog.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>

            <select value={orderBy} onChange={(e) => setOrderBy(e.target.value)}>
              <option value="name_asc">Nombre A-Z</option>
              <option value="hours_desc">Más Horas Aportadas</option>
              <option value="id_desc">Últimos Registrados</option>
            </select>
          </div>
        </div>

        {/* COLABORADORES TABLE */}
        {loading ? (
          <div className="empty-state">
            <h3>Cargando información...</h3>
            <p>Obteniendo lista de colaboradores del servidor</p>
          </div>
        ) : (
          <div className="colaboradores-table-container">
            <table className="colaboradores-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Colaborador</th>
                  <th>Ubicación</th>
                  <th>Habilidades clave</th>
                  <th>Horas totales</th>
                  <th>Estado</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {processedUsers.map((u) => (
                  <tr key={u.id}>
                    <td>{u.id}</td>
                    <td>
                      <div className="user-profile-col">
                        {u.profile_image ? (
                          <img src={u.profile_image} alt="" className="user-avatar" />
                        ) : (
                          <div className="user-avatar">
                            {getInitials(u)}
                          </div>
                        )}
                        <div className="user-details">
                          <span className="user-name">
                            {u.first_name || u.last_name
                              ? `${u.first_name || ""} ${u.last_name || ""}`.trim()
                              : u.username}
                          </span>
                          <span className="user-email">{u.email}</span>
                        </div>
                      </div>
                    </td>
                    <td>
                      {u.profile?.ciudad || "No definida"}
                      <span style={{ display: "block", fontSize: "0.78rem", color: "var(--text-light)" }}>
                        {u.profile?.pais || ""}
                      </span>
                    </td>
                    <td>
                      {u.skills && u.skills.length > 0 ? (
                        u.skills.slice(0, 3).map((s, idx) => (
                          <span key={idx} className="skill-badge">
                            {s.skill_name || `Skill ${s.skill}`}
                          </span>
                        ))
                      ) : (
                        <span style={{ fontSize: "0.8rem", color: "var(--text-light)" }}>Ninguna declarada</span>
                      )}
                      {u.skills && u.skills.length > 3 && (
                        <span style={{ fontSize: "0.78rem", color: "var(--primary)", fontWeight: "bold" }}>
                          +{u.skills.length - 3} más
                        </span>
                      )}
                    </td>
                    <td>
                      <strong style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                        <Clock size={14} color="var(--warning)" />
                        {u.profile?.total_hours || 0} hrs
                      </strong>
                    </td>
                    <td>
                      <span className={`status-badge ${u.profile?.is_available ? "status-approved" : "status-rejected"}`}>
                        <span className="status-dot"></span>
                        {u.profile?.is_available ? "Disponible" : "Ocupado"}
                      </span>
                    </td>
                    <td>
                      <div className="table-actions">
                        <button className="small-btn view-small" onClick={() => openViewProfile(u, false)}>
                          <Eye size={14} />
                          Ver ficha
                        </button>
                        <button className="small-btn edit-small" onClick={() => openViewProfile(u, true)}>
                          <Edit size={14} />
                          Editar
                        </button>
                        <button className="small-btn delete-small" onClick={() => handleDeleteUser(u.id)}>
                          <Trash2 size={14} />
                          Dar de baja
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {processedUsers.length === 0 && (
              <div className="empty-state">
                <h3>No se encontraron colaboradores</h3>
                <p>Prueba ajustando los términos de búsqueda o filtros 🔍</p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* FULL-SIZE DETAILS / EDIT DIALOG */}
      {profileUser && (
        <div className="modal-overlay">
          <div className="full-modal">
            {/* MODAL HEADER */}
            <div className="modal-header">
              <h2>Ficha de Colaborador: {profileForm.username} (ID: {profileUser.id})</h2>
              <button className="cancel-btn" onClick={() => setProfileUser(null)}>
                ✕
              </button>
            </div>

            {/* CONTENT */}
            <div className="full-modal-content grid-3">
              
              {/* SECTION 1: PERSONAL INFO */}
              <div className="profile-section">
                <h3>Datos Personales</h3>
                <div className="profile-grid">
                  <div className="form-group">
                    <label><Mail size={12} /> Correo Electrónico</label>
                    <input
                      type="email"
                      value={profileForm.email}
                      disabled={!isEditMode}
                      onChange={(e) => setProfileForm({ ...profileForm, email: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label><User size={12} /> Nombre de Usuario</label>
                    <input
                      value={profileForm.username}
                      disabled={!isEditMode}
                      onChange={(e) => setProfileForm({ ...profileForm, username: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label><Phone size={12} /> Teléfono de Contacto</label>
                    <input
                      value={profileForm.telefono}
                      disabled={!isEditMode}
                      onChange={(e) => setProfileForm({ ...profileForm, telefono: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label><Calendar size={12} /> Fecha de Nacimiento</label>
                    <input
                      type="date"
                      value={profileForm.fecha_nacimiento}
                      disabled={!isEditMode}
                      onChange={(e) => setProfileForm({ ...profileForm, fecha_nacimiento: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label><MapPin size={12} /> Dirección</label>
                    <input
                      value={profileForm.direccion}
                      disabled={!isEditMode}
                      onChange={(e) => setProfileForm({ ...profileForm, direccion: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label>Breve biografía</label>
                    <textarea
                      rows="3"
                      value={profileForm.bio}
                      disabled={!isEditMode}
                      onChange={(e) => setProfileForm({ ...profileForm, bio: e.target.value })}
                    />
                  </div>
                  <div className="form-group" style={{ flexDirection: "row", gap: "10px", marginTop: "10px" }}>
                    <label className={`checkbox-pill ${profileForm.is_active_volunteer ? "active" : ""}`}>
                      <input
                        type="checkbox"
                        disabled={!isEditMode}
                        checked={profileForm.is_active_volunteer}
                        onChange={(e) => setProfileForm({ ...profileForm, is_active_volunteer: e.target.checked })}
                      />
                      <span>Colaborador Activo</span>
                    </label>
                  </div>
                </div>
              </div>

              {/* SECTION 2: VOLUNTEERING PROFILE & SKILLS */}
              <div className="profile-section">
                <h3>Perfil de Voluntariado</h3>
                <div className="profile-grid">
                  <div className="form-group">
                    <label><Briefcase size={12} /> Nivel de Experiencia (1-5)</label>
                    <input
                      type="number"
                      min="1"
                      max="5"
                      value={volunteerForm.experience_level}
                      disabled={!isEditMode}
                      onChange={(e) => setVolunteerForm({ ...volunteerForm, experience_level: parseInt(e.target.value) || 1 })}
                    />
                  </div>
                  <div className="form-group">
                    <label><Clock size={12} /> Horas Disponibles / Semana</label>
                    <input
                      type="number"
                      min="0"
                      value={volunteerForm.available_hours_per_week}
                      disabled={!isEditMode}
                      onChange={(e) => setVolunteerForm({ ...volunteerForm, available_hours_per_week: parseInt(e.target.value) || 0 })}
                    />
                  </div>
                  <div className="form-group">
                    <label><MapPin size={12} /> Ciudad / País</label>
                    <div style={{ display: "flex", gap: "10px" }}>
                      <input
                        placeholder="Ciudad"
                        value={volunteerForm.ciudad}
                        disabled={!isEditMode}
                        onChange={(e) => setVolunteerForm({ ...volunteerForm, ciudad: e.target.value })}
                      />
                      <input
                        placeholder="País"
                        value={volunteerForm.pais}
                        disabled={!isEditMode}
                        onChange={(e) => setVolunteerForm({ ...volunteerForm, pais: e.target.value })}
                      />
                    </div>
                  </div>

                  {isEditMode && (
                    <div className="form-group" style={{ gridColumn: "1 / -1" }}>
                      <label>Elegir Coordenadas en Mapa</label>
                      <LocationPicker
                        lat={volunteerForm.lat}
                        lng={volunteerForm.lng}
                        onChange={(loc) => {
                          setVolunteerForm(prev => ({
                            ...prev,
                            lat: loc.lat,
                            lng: loc.lng,
                            ...(loc.ciudad && { ciudad: loc.ciudad })
                          }));
                          if (loc.direccion) {
                            setProfileForm(prev => ({
                              ...prev,
                              direccion: loc.direccion
                            }));
                          }
                        }}
                      />
                    </div>
                  )}

                  <div className="form-group" style={{ flexDirection: "row", gap: "10px" }}>
                    <label className={`checkbox-pill ${volunteerForm.is_available ? "active" : ""}`}>
                      <input
                        type="checkbox"
                        disabled={!isEditMode}
                        checked={volunteerForm.is_available}
                        onChange={(e) => setVolunteerForm({ ...volunteerForm, is_available: e.target.checked })}
                      />
                      <span>Disponible para asignación</span>
                    </label>
                  </div>
                </div>

                <hr style={{ border: "0", borderTop: "1px solid #f1f5f9", margin: "10px 0" }} />
                
                {/* Skill administration */}
                <h3>Habilidades del Colaborador</h3>
                {isEditMode && (
                  <div className="profile-grid" style={{ gap: "8px" }}>
                    <select
                      value={newSkill.skill}
                      onChange={(e) => setNewSkill({ ...newSkill, skill: e.target.value })}
                    >
                      <option value="">Seleccionar habilidad...</option>
                      {skillsCatalog.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                    <div style={{ display: "flex", gap: "10px" }}>
                      <input
                        type="number"
                        placeholder="Nivel (%)"
                        min="1"
                        max="100"
                        value={newSkill.level}
                        onChange={(e) => setNewSkill({ ...newSkill, level: parseInt(e.target.value) || 50 })}
                      />
                      <button className="primary-btn" onClick={addSkill} style={{ width: "100%", justifyContent: "center" }}>
                        Añadir
                      </button>
                    </div>
                  </div>
                )}

                <div className="skills-list">
                  {skillsList.map((s, index) => (
                    <div key={index} className="skill-item">
                      <span>{s.skill_name || `Skill ${s.skill_id || s.skill}`} ({s.level || 50}%)</span>
                      {isEditMode && (
                        <button onClick={() => deleteSkill(index)}>✕</button>
                      )}
                    </div>
                  ))}
                  {skillsList.length === 0 && (
                    <span style={{ fontSize: "0.82rem", color: "var(--text-light)", fontStyle: "italic" }}>
                      No se han configurado habilidades.
                    </span>
                  )}
                </div>
              </div>

              {/* SECTION 3: TABS FOR STREAMS (ACTIVITIES, TASKS, DONATIONS) */}
              <div className="profile-section">
                <div className="detail-tabs">
                  <button
                    className={`tab-btn ${activeTab === "activities" ? "active" : ""}`}
                    onClick={() => setActiveTab("activities")}
                  >
                    <HandHelping size={14} style={{ marginRight: "4px", display: "inline-block", verticalAlign: "middle" }} />
                    Actividades ({allActivities.filter(a => a.user?.id === profileUser.id).length})
                  </button>
                  <button
                    className={`tab-btn ${activeTab === "tasks" ? "active" : ""}`}
                    onClick={() => setActiveTab("tasks")}
                  >
                    <ClipboardList size={14} style={{ marginRight: "4px", display: "inline-block", verticalAlign: "middle" }} />
                    Tareas ({allTasks.filter(t => t.volunteers?.some(v => v.volunteer === profileUser.id)).length})
                  </button>
                  <button
                    className={`tab-btn ${activeTab === "donations" ? "active" : ""}`}
                    onClick={() => setActiveTab("donations")}
                  >
                    <HandCoins size={14} style={{ marginRight: "4px", display: "inline-block", verticalAlign: "middle" }} />
                    Donaciones ({userDonations.length})
                  </button>
                </div>

                <div className="tab-content-panel">
                  
                  {/* TAB 1: ACTIVITIES */}
                  {activeTab === "activities" && (
                    <>
                      {allActivities.filter(a => a.user?.id === profileUser.id).map(a => (
                        <div key={a.id} className="history-item-card">
                          <div className="history-item-details">
                            <span className="history-item-title">{a.activity?.title || "Actividad sin título"}</span>
                            <span className="history-item-subtitle">Postulado el {new Date(a.applied_at).toLocaleDateString()}</span>
                          </div>
                          <span className={`history-item-badge status-badge ${a.status === "completed" || a.status === "approved" || a.status === "present" ? "status-approved" : "status-rejected"}`}>
                            {a.status.toUpperCase()}
                          </span>
                        </div>
                      ))}
                      {allActivities.filter(a => a.user?.id === profileUser.id).length === 0 && (
                        <div style={{ textAlign: "center", padding: "30px", color: "var(--text-light)" }}>
                          No se han encontrado postulaciones a actividades de campaña.
                        </div>
                      )}
                    </>
                  )}

                  {/* TAB 2: TASKS */}
                  {activeTab === "tasks" && (
                    <>
                      {allTasks.filter(t => t.volunteers?.some(v => v.volunteer === profileUser.id)).map(t => {
                        const myAss = t.volunteers.find(v => v.volunteer === profileUser.id);
                        return (
                          <div key={t.id} className="history-item-card">
                            <div className="history-item-details">
                              <span className="history-item-title">{t.title}</span>
                              <span className="history-item-subtitle">Prioridad: {t.priority.toUpperCase()} | Fecha: {t.scheduled_date ? new Date(t.scheduled_date).toLocaleDateString() : "No agendada"}</span>
                            </div>
                            <span className={`history-item-badge status-badge ${myAss?.status === "completed" ? "status-approved" : "status-rejected"}`}>
                              {myAss ? myAss.status.toUpperCase() : "PENDIENTE"}
                            </span>
                          </div>
                        );
                      })}
                      {allTasks.filter(t => t.volunteers?.some(v => v.volunteer === profileUser.id)).length === 0 && (
                        <div style={{ textAlign: "center", padding: "30px", color: "var(--text-light)" }}>
                          No se han encontrado tareas operativas asignadas a este colaborador.
                        </div>
                      )}
                    </>
                  )}

                  {/* TAB 3: DONATIONS */}
                  {activeTab === "donations" && (
                    <>
                      {donationsLoading ? (
                        <div style={{ textAlign: "center", padding: "20px" }}>Obteniendo donaciones...</div>
                      ) : (
                        userDonations.map(d => (
                          <div key={d.id} className="history-item-card">
                            <div className="history-item-details">
                              <span className="history-item-title">Donación #{d.id} - Destino: {d.destination_type === "campaign" ? "Campaña" : "Fundación"}</span>
                              <span className="history-item-subtitle">
                                {d.money_amount ? `Monto: $${d.money_amount}` : `Donación en Especie`} | Registrada: {new Date(d.created_at).toLocaleDateString()}
                              </span>
                            </div>
                            <span className={`history-item-badge status-badge ${d.status === "received" || d.status === "accepted" || d.status === "distributed" ? "status-approved" : "status-rejected"}`}>
                              {d.status.toUpperCase()}
                            </span>
                          </div>
                        ))
                      )}
                      {!donationsLoading && userDonations.length === 0 && (
                        <div style={{ textAlign: "center", padding: "30px", color: "var(--text-light)" }}>
                          No se registran donaciones realizadas por este colaborador.
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>

            </div>

            {/* MODAL FOOTER */}
            <div className="modal-footer">
              <button className="cancel-btn" onClick={() => setProfileUser(null)}>
                Cerrar
              </button>
              {isEditMode && (
                <button className="primary-btn" onClick={saveProfile}>
                  <Save size={16} /> Guardar cambios
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* CONFIRM / ALERT MODAL */}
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
    </div>
  );
}

export default Colaboradores;
