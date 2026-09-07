import React, { useEffect, useState } from "react";
import Sidebar from "./Sidebar";
import "./Users.css";
import { getRoles } from "../services/roleService";
import { API_URL } from "../services/api";
import {
  getUsers,
  createUser,
  deleteUser,
  updateUser,
  restoreUser
} from "../services/authService";
import LocationPicker from "./LocationPicker";

import ConfirmModal from "./ConfirmModal/ConfirmModal";
import UserReportPreviewModal from "./ReportPreviewModal/UserReportPreviewModal";

import {
  Plus,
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
  UserPlus,
  Award,
  MapPin,
  Phone,
  Calendar,
  Briefcase,
  XCircle,
  CheckCircle,
  Clock,
  ClipboardList,
  FileDown
} from "lucide-react";

function Users() {
  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [profileUser, setProfileUser] = useState(null);

  const [search, setSearch] = useState("");
  const [selectedRole, setSelectedRole] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [orderBy, setOrderBy] = useState("id_asc");
  const [groupByRole, setGroupByRole] = useState(false);

  const [confirmState, setConfirmState] = useState({ open: false, onConfirm: null, title: "", message: "" });
  const openConfirm = ({ title, message, confirmText, variant, icon, onConfirm }) => {
    setConfirmState({ open: true, title, message, confirmText, variant, icon, onConfirm });
  };
  const closeConfirm = () => setConfirmState(s => ({ ...s, open: false, onConfirm: null }));
  const [form, setForm] = useState({
    email: "",
    username: "",
    password: "",
    role: "",
  });

  const [errors, setErrors] = useState({
    email: "",
    username: "",
    password: "",
    role: "",
  });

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

  const [skillsCatalog, setSkillsCatalog] = useState([]);

  const saveProfile = async () => {
    try {
      let payload = {};

      if (profileForm.email) payload.email = profileForm.email;
      if (profileForm.username) payload.username = profileForm.username;
      if (profileForm.telefono) payload.telefono = profileForm.telefono;
      if (profileForm.fecha_nacimiento) payload.fecha_nacimiento = profileForm.fecha_nacimiento;
      if (profileForm.direccion) payload.direccion = profileForm.direccion;
      if (profileForm.bio) payload.bio = profileForm.bio;
      payload.is_active_volunteer = profileForm.is_active_volunteer;

      let profilePayload = {};

      if (volunteerForm.experience_level !== "")
        profilePayload.experience_level = volunteerForm.experience_level;

      if (volunteerForm.available_hours_per_week !== "")
        profilePayload.available_hours_per_week = volunteerForm.available_hours_per_week;

      if (volunteerForm.ciudad) profilePayload.ciudad = volunteerForm.ciudad;
      if (volunteerForm.pais) profilePayload.pais = volunteerForm.pais;
      if (volunteerForm.lat) profilePayload.lat = volunteerForm.lat;
      if (volunteerForm.lng) profilePayload.lng = volunteerForm.lng;

      if (volunteerForm.max_distance_km !== "")
        profilePayload.max_distance_km = volunteerForm.max_distance_km;

      profilePayload.is_available = volunteerForm.is_available;

      if (Object.keys(profilePayload).length > 0) {
        payload.profile = profilePayload;
      }

      if (skillsList.length > 0) {
        payload.skills = skillsList.map((s) => ({
          skill: parseInt(s.skill),
          level: parseInt(s.level || 0),
          years_experience: parseInt(s.years_experience || 0),
          is_certified: s.is_certified || false,
        }));
      }

      const res = await fetch(
        `${API_URL}/api/users/${profileUser.id}/`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(payload),
        }
      );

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
        message: "Perfil actualizado correctamente ✅",
        confirmText: "Aceptar",
        variant: "success",
        showCancel: false,
        onConfirm: () => {
          closeConfirm();
          setProfileUser(null);
          loadUsers();
        }
      });
    } catch (err) {
      console.error(err);
      openConfirm({
        title: "Error",
        message: "Error guardando perfil",
        confirmText: "Entendido",
        variant: "danger",
        showCancel: false,
        onConfirm: closeConfirm,
      });
    }
  };

  const openProfile = async (user) => {
    try {
      const res = await fetch(`${API_URL}/api/users/${user.id}/`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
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

      if (data.skills) {
        setSkillsList(data.skills);
      } else {
        setSkillsList([]);
      }
    } catch (error) {
      console.error("Error cargando perfil", error);
    }
  };

  const loadSkills = async () => {
    const res = await fetch(`${API_URL}/api/skills/`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json();
    setSkillsCatalog(data.results || data);
  };

  const addSkill = () => {
    const exists = skillsList.some(s => s.skill == newSkill.skill);
    if (exists) {
      openConfirm({
        title: "Habilidad duplicada",
        message: "Ya agregaste esa habilidad.",
        confirmText: "Entendido",
        variant: "warning",
        showCancel: false,
        onConfirm: closeConfirm,
      });
      return;
    }
    if (!newSkill.skill) return;

    setSkillsList([...skillsList, { ...newSkill }]);

    setNewSkill({
      skill: "",
      level: 50,
      years_experience: 0,
      is_certified: false,
    });
  };

  const getProcessedUsers = () => {
    let filtered = Array.isArray(users) ? [...users] : [];

    if (search) {
      filtered = filtered.filter(
        (u) =>
          u.username.toLowerCase().includes(search.toLowerCase()) ||
          u.email.toLowerCase().includes(search.toLowerCase())
      );
    }

    if (selectedRole) {
      filtered = filtered.filter(
        (u) => u.role?.id === parseInt(selectedRole)
      );
    }

    if (statusFilter) {
      filtered = filtered.filter((u) =>
        statusFilter === "activo" ? u.is_active : !u.is_active
      );
    }

    if (orderBy === "id_asc") {
      filtered.sort((a, b) => a.id - b.id);
    } else if (orderBy === "id_desc") {
      filtered.sort((a, b) => b.id - a.id);
    } else if (orderBy === "name_asc") {
      filtered.sort((a, b) => a.username.localeCompare(b.username));
    }

    return filtered;
  };

  const groupedUsers = () => {
    const data = getProcessedUsers();

    if (!groupByRole) return { Todos: data };

    const groups = {};

    data.forEach((u) => {
      const roleName = u.role?.name || "Sin rol";
      if (!groups[roleName]) groups[roleName] = [];
      groups[roleName].push(u);
    });

    return groups;
  };

  const token = localStorage.getItem("token");

  const loadUsers = async () => {
    const data = await getUsers(token);
    setUsers(data.results || data); 
  };

  useEffect(() => {
    loadUsers();
    loadRoles();
    loadSkills();
  }, []);

  const validateField = (name, value) => {
    let error = "";

    if (name === "email") {
      if (!value) error = "Email obligatorio";
      else if (!/\S+@\S+\.\S+/.test(value)) error = "Email inválido";
    }
    if (name === "role") {
      if (!value) error = "Rol obligatorio";
    }

    if (name === "username") {
        if (!value) error = "Username obligatorio";
        else if (value.includes(" ")) error = "No se permiten espacios";
    }

    if (name === "password" && !editingUser) {
      if (!value) error = "Contraseña obligatoria";
      else if (value.length < 6)
        error = "La contraseña debe tener al menos 6 caracteres";
    }

    setErrors((prev) => ({ ...prev, [name]: error }));
    return error === "";
  };

  const handleChange = (field, value) => {
    setForm({ ...form, [field]: value });
    validateField(field, value);
  };

  const loadRoles = async () => {
    try {
      const data = await getRoles(token);
      const rolesData = Array.isArray(data) ? data : data.results || [];
      setRoles(rolesData);
    } catch (error) {
      console.error("Error cargando roles", error);
      setRoles([]);
    }
  };

  const handleSubmit = async () => {
    const validEmail = validateField("email", form.email);
    const validUsername = validateField("username", form.username);
    const validPassword = validateField("password", form.password);
    const validRole = validateField("role", form.role);

    if (!validEmail || !validUsername || !validRole || (!editingUser && !validPassword)) {
      openConfirm({
        title: "Errores en el formulario",
        message: "Por favor corrige los errores en el formulario antes de continuar.",
        confirmText: "Entendido",
        variant: "warning",
        showCancel: false,
        onConfirm: closeConfirm,
      });
      return;
    }

    let payload = {
      email: form.email,
      username: form.username,
      role: parseInt(form.role),
    };

    if (form.password) {
      payload.password = form.password;
    }

    let response;

    if (editingUser) {
      response = await updateUser(editingUser.id, payload, token);
    } else {
      response = await createUser(payload, token);
    }

    if (response.error || response.detail) {
      console.error(response);
      let errorMsg = "Error al guardar usuario";
      
      const errData = response.error || response.detail;
      if (typeof errData === "object") {
        const firstKey = Object.keys(errData)[0];
        const firstError = errData[firstKey];
        if (Array.isArray(firstError)) {
          errorMsg = `${firstKey}: ${firstError[0]}`;
        } else {
          errorMsg = `${firstKey}: ${firstError}`;
        }
      } else if (typeof errData === "string") {
        errorMsg = errData;
      }

      openConfirm({
        title: "Error de registro",
        message: `No se pudo completar la acción: ${errorMsg}`,
        confirmText: "Entendido",
        variant: "danger",
        showCancel: false,
        onConfirm: closeConfirm,
      });
      return;
    }

    closeModal();
    loadUsers();
  };

  const handleDelete = (id) => {
    openConfirm({
      title: "¿Desactivar usuario?",
      message: "Esta acción dará de baja al usuario (Baja Lógica). El usuario no podrá iniciar sesión pero sus datos históricos se conservarán.",
      confirmText: "Sí, dar de baja",
      variant: "danger",
      icon: "trash",
      onConfirm: async () => {
        closeConfirm();
        await deleteUser(id, token);
        loadUsers();
      },
    });
  };

  const handleRestore = (id) => {
    openConfirm({
      title: "¿Restaurar usuario?",
      message: "Esta acción volverá a activar al usuario para que pueda acceder nuevamente al sistema.",
      confirmText: "Sí, restaurar",
      variant: "success",
      icon: "check",
      onConfirm: async () => {
        closeConfirm();
        await restoreUser(id, token);
        loadUsers();
      },
    });
  };

  const openCreate = () => {
    setEditingUser(null);
    setForm({ email: "", username: "", password: "", role: "" });
    setErrors({ email: "", username: "", password: "", role: "" });
    setModalOpen(true);
  };

  const openEdit = (user) => {
    setEditingUser(user);
    setForm({
      email: user.email,
      username: user.username,
      password: "",
      role: user.role?.id || user.role || "",
    });
    setErrors({ email: "", username: "", password: "", role: "" });
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setEditingUser(null);
    setForm({ email: "", username: "", password: "", role: "" });
    setErrors({ email: "", username: "", password: "", role: "" });
  };

  const getInitials = (user) => {
    if (user?.first_name || user?.last_name) {
      return `${user.first_name?.[0] || ""}${user.last_name?.[0] || ""}`.toUpperCase();
    }
    return (user?.username?.[0] || user?.email?.[0] || "U").toUpperCase();
  };

  const getRoleBadgeClass = (roleName) => {
    const name = (roleName || "").toLowerCase();
    if (name.includes("admin")) return "role-badge admin";
    if (name.includes("voluntario")) return "role-badge volunteer";
    return "role-badge other";
  };

  // Metrics
  const totalUsers = users.length;
  const adminCount = users.filter((u) => u.role?.name?.toLowerCase().includes("admin") || u.role?.name?.toLowerCase().includes("administrador")).length;
  const volunteerCount = users.filter((u) => u.role?.name?.toLowerCase().includes("voluntario")).length;
  const inactiveCount = users.filter((u) => !u.is_active).length;

  return (
    <div className="layout">
      <Sidebar />

      <div className="users-container">
        {/* HEADER */}
        <div className="users-header">
          <div>
            <h1>Administración de Usuarios</h1>
            <p className="subtitle">Gestiona las cuentas de los usuarios, roles y perfiles</p>
          </div>

          <div style={{display: "flex", gap: "10px"}}>
            <button className="secondary-btn" style={{display: "flex", alignItems: "center", gap: "8px", background: "#f8fafc", color: "#3b82f6", border: "1px solid #3b82f6", padding: "10px 16px", borderRadius: "10px", fontWeight: "600", cursor: "pointer"}} onClick={() => setReportModalOpen(true)}>
              <FileDown size={16} />
              Generar Reporte
            </button>
            <button className="primary-btn" onClick={openCreate}>
              <Plus size={16} />
              Nuevo usuario
            </button>
          </div>
        </div>

        {/* METRICS */}
        <div className="stats-grid">
          <div className="stat-card total">
            <div className="stat-info">
              <h3>Total Usuarios</h3>
              <p className="stat-value">{totalUsers}</p>
            </div>
            <div className="stat-icon-box">
              <User size={24} />
            </div>
          </div>
          <div className="stat-card pending">
            <div className="stat-info">
              <h3>Administradores</h3>
              <p className="stat-value">{adminCount}</p>
            </div>
            <div className="stat-icon-box">
              <Shield size={24} />
            </div>
          </div>
          <div className="stat-card approved">
            <div className="stat-info">
              <h3>Voluntarios</h3>
              <p className="stat-value">{volunteerCount}</p>
            </div>
            <div className="stat-icon-box">
              <Award size={24} />
            </div>
          </div>
          <div className="stat-card rejected">
            <div className="stat-info">
              <h3>Inactivos</h3>
              <p className="stat-value">{inactiveCount}</p>
            </div>
            <div className="stat-icon-box">
              <XCircle size={24} />
            </div>
          </div>
        </div>

        {/* TOOLBAR */}
        <div className="toolbar-container">
          <div className="filters-row">
            <div className="search-box-wrapper">
              <Search size={18} />
              <input
                placeholder="Buscar por nombre o email..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <select value={selectedRole} onChange={(e) => setSelectedRole(e.target.value)}>
              <option value="">Todos los roles</option>
              {Array.isArray(roles) &&
                roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>

            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="">Todos los estados</option>
              <option value="activo">Activos</option>
              <option value="inactivo">Inactivos</option>
            </select>

            <select value={orderBy} onChange={(e) => setOrderBy(e.target.value)}>
              <option value="id_asc">ID Ascendente</option>
              <option value="id_desc">ID Descendente</option>
              <option value="name_asc">Nombre A-Z</option>
            </select>

            <div 
              className={`checkbox-pill ${groupByRole ? "active" : ""}`}
              onClick={() => setGroupByRole(!groupByRole)}
            >
              <input
                type="checkbox"
                checked={groupByRole}
                readOnly
              />
              <span>Agrupar por rol</span>
            </div>
          </div>
        </div>

        {/* TABLA */}
        <div className="users-table-container">
          <table className="users-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Usuario</th>
                <th>Username</th>
                <th>Rol</th>
                <th>Estado</th>
                <th>Acciones</th>
              </tr>
            </thead>

            <tbody>
              {Object.entries(groupedUsers()).map(([group, usersList]) => (
                <React.Fragment key={group}>
                  {groupByRole && (
                    <tr className="group-header">
                      <td colSpan="6">{group}</td>
                    </tr>
                  )}

                  {usersList.map((u) => (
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
                      <td><strong>{u.username}</strong></td>
                      <td>
                        <span className={getRoleBadgeClass(u.role?.name)}>
                          {u.role?.name || "Sin Rol"}
                        </span>
                      </td>
                      <td>
                        <span className={`status-badge ${u.is_active ? "status-approved" : "status-rejected"}`}>
                          <span className="status-dot"></span>
                          {u.is_active ? "Activo" : "Inactivo"}
                        </span>
                      </td>
                      <td>
                        <div className="table-actions">
                          <button className="small-btn" onClick={() => openProfile(u)}>
                            <Eye size={14} />
                            Ver
                          </button>

                          <button className="small-btn edit-small" onClick={() => openEdit(u)}>
                            <Edit size={14} />
                            Editar
                          </button>         

                          {u.is_active ? (
                            <button className="small-btn delete-small" onClick={() => handleDelete(u.id)}>
                              <Trash2 size={14} />
                              Dar de baja
                            </button>
                          ) : (
                            <button className="small-btn" style={{color: 'var(--success)', borderColor: 'var(--success)'}} onClick={() => handleRestore(u.id)}>
                              <CheckCircle size={14} />
                              Restaurar
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </React.Fragment>
              ))}
            </tbody>
          </table>

          {users.length === 0 && (
            <div className="empty-state">
              <h3>No hay usuarios</h3>
              <p>Haz clic en "Nuevo usuario" para registrar el primero 🚀</p>
            </div>
          )}
        </div>
      </div>

      {/* MODAL CREAR / EDITAR */}
      {modalOpen && (
        <div className="modal-overlay">
          <div className="modal">
            <h3>
              <UserPlus size={20} />
              {editingUser ? "Editar usuario" : "Crear usuario"}
            </h3>

            <div className="form-group">
              <label>
                <Mail size={14} />
                Email
              </label>
              <input
                type="email"
                placeholder="correo@ejemplo.com"
                value={form.email}
                onChange={(e) => handleChange("email", e.target.value)}
              />
              {errors.email && <p className="form-error">{errors.email}</p>}
            </div>

            <div className="form-group">
              <label>
                <User size={14} />
                Nombre de usuario
              </label>
              <input
                placeholder="Nombre_Usuario"
                value={form.username}
                onChange={(e) => handleChange("username", e.target.value)}
              />
              {errors.username && <p className="form-error">{errors.username}</p>}
            </div>

            <div className="form-group">
              <label>Contraseña</label>
              <input
                type="password"
                placeholder={editingUser ? "Dejar en blanco para no cambiar" : "Contraseña..."}
                value={form.password}
                onChange={(e) => handleChange("password", e.target.value)}
              />
              {errors.password && <p className="form-error">{errors.password}</p>}
            </div>

            <div className="form-group">
              <label>
                <Shield size={14} />
                Rol
              </label>
              <select
                value={form.role || ""}
                onChange={(e) => handleChange("role", e.target.value)}
              >
                <option value="">Selecciona un rol</option>
                {Array.isArray(roles) &&
                  roles.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                ))}
              </select>
              {errors.role && <p className="form-error">{errors.role}</p>}
            </div>

            <div className="modal-actions">
              <button className="cancel-btn" onClick={closeModal}>
                Cancelar
              </button>

              <button className="primary-btn" onClick={handleSubmit}>
                {editingUser ? "Actualizar" : "Crear"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PERFIL EDITABLE / DETALLADO */}
      {profileUser && (
        <div className="modal-overlay full">
          <div className="full-modal">
            {/* HEADER */}
            <div className="modal-header">
              <h2>Detalles y Perfil de {profileUser.username}</h2>
              <button className="cancel-btn" onClick={() => setProfileUser(null)}>
                ✕
              </button>
            </div>

            {/* CONTENT */}
            <div className="full-modal-content grid-3">
              {/* DATOS DEL USUARIO */}
              <div className="profile-section">
                <h3>Datos de Cuenta y Contacto</h3>
                <div className="profile-grid">
                  <div className="form-group">
                    <label>Email</label>
                    <input
                      type="email"
                      value={profileForm.email}
                      onChange={(e) =>
                        setProfileForm({ ...profileForm, email: e.target.value })
                      }
                    />
                  </div>

                  <div className="form-group">
                    <label>Nombre de usuario</label>
                    <input
                      value={profileForm.username}
                      onChange={(e) =>
                        setProfileForm({ ...profileForm, username: e.target.value })
                      }
                    />
                  </div>

                  <div className="form-group">
                    <label>Teléfono</label>
                    <input
                      placeholder="Teléfono..."
                      value={profileForm.telefono}
                      onChange={(e) =>
                        setProfileForm({ ...profileForm, telefono: e.target.value })
                      }
                    />
                  </div>

                  <div className="form-group">
                    <label>Fecha de nacimiento</label>
                    <input
                      type="date"
                      value={profileForm.fecha_nacimiento}
                      onChange={(e) =>
                        setProfileForm({ ...profileForm, fecha_nacimiento: e.target.value })
                      }
                    />
                  </div>

                  <div className="form-group">
                    <label>Dirección</label>
                    <input
                      placeholder="Dirección..."
                      value={profileForm.direccion}
                      onChange={(e) =>
                        setProfileForm({ ...profileForm, direccion: e.target.value })
                      }
                    />
                  </div>

                  <div className="form-group">
                    <label>Biografía</label>
                    <textarea
                      placeholder="Escribe la biografía o notas..."
                      value={profileForm.bio}
                      onChange={(e) =>
                        setProfileForm({ ...profileForm, bio: e.target.value })
                      }
                    />
                  </div>

                  <label className="checkbox-pill active">
                    <input
                      type="checkbox"
                      checked={profileForm.is_active_volunteer}
                      onChange={(e) =>
                        setProfileForm({
                          ...profileForm,
                          is_active_volunteer: e.target.checked,
                        })
                      }
                    />
                    <span>Voluntario activo</span>
                  </label>
                </div>
              </div>

              {/* PERFIL DE VOLUNTARIO */}
              <div className="profile-section">
                <h3>Configuración de Voluntariado</h3>
                <div className="profile-grid">
                  <div className="form-group">
                    <label>Nivel de experiencia (1-5)</label>
                    <input
                      type="number"
                      min="1"
                      max="5"
                      value={volunteerForm.experience_level}
                      onChange={(e) =>
                        setVolunteerForm({
                          ...volunteerForm,
                          experience_level: parseInt(e.target.value) || 1,
                        })
                      }
                    />
                  </div>

                  <div className="form-group">
                    <label>Horas disponibles / semana</label>
                    <input
                      type="number"
                      value={volunteerForm.available_hours_per_week}
                      onChange={(e) =>
                        setVolunteerForm({
                          ...volunteerForm,
                          available_hours_per_week: parseInt(e.target.value) || 0,
                        })
                      }
                    />
                  </div>

                  <div className="form-group">
                    <label>Ciudad</label>
                    <input
                      placeholder="Ciudad..."
                      value={volunteerForm.ciudad}
                      onChange={(e) =>
                        setVolunteerForm({ ...volunteerForm, ciudad: e.target.value })
                      }
                    />
                  </div>

                  <div className="form-group">
                    <label>País</label>
                    <input
                      placeholder="País..."
                      value={volunteerForm.pais}
                      onChange={(e) =>
                        setVolunteerForm({ ...volunteerForm, pais: e.target.value })
                      }
                    />
                  </div>

                  <div className="form-group" style={{ gridColumn: "1 / -1" }}>
                    <label>Ubicación (Mapa)</label>
                    <LocationPicker 
                      lat={volunteerForm.lat} 
                      lng={volunteerForm.lng} 
                      onChange={(location) => {
                        setVolunteerForm(prev => ({
                          ...prev,
                          lat: location.lat,
                          lng: location.lng,
                          ...(location.ciudad && { ciudad: location.ciudad })
                        }));
                        if (location.direccion) {
                          setProfileForm(prev => ({
                            ...prev,
                            direccion: location.direccion
                          }));
                        }
                      }} 
                    />
                  </div>

                  <div className="form-group">
                    <label>Latitud</label>
                    <input
                      placeholder="Coordenada Lat..."
                      value={volunteerForm.lat}
                      onChange={(e) =>
                        setVolunteerForm({ ...volunteerForm, lat: e.target.value })
                      }
                    />
                  </div>

                  <div className="form-group">
                    <label>Longitud</label>
                    <input
                      placeholder="Coordenada Lng..."
                      value={volunteerForm.lng}
                      onChange={(e) =>
                        setVolunteerForm({ ...volunteerForm, lng: e.target.value })
                      }
                    />
                  </div>


                  <div className="form-group">
                    <label>Distancia máxima (km)</label>
                    <input
                      type="number"
                      value={volunteerForm.max_distance_km}
                      onChange={(e) =>
                        setVolunteerForm({
                          ...volunteerForm,
                          max_distance_km: e.target.value,
                        })
                      }
                    />
                  </div>

                  <label className="checkbox-pill active">
                    <input
                      type="checkbox"
                      checked={volunteerForm.is_available}
                      onChange={(e) =>
                        setVolunteerForm({ ...volunteerForm, is_available: e.target.checked })
                      }
                    />
                    <span>Disponible para actividades</span>
                  </label>
                </div>
              </div>

              {/* HABILIDADES */}
              <div className="profile-section">
                <h3>Habilidades y Certificaciones</h3>
                <div className="profile-grid">
                  <div className="form-group">
                    <label>Seleccionar habilidad</label>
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
                  </div>

                  <div className="form-group">
                    <label>Nivel de dominio (%)</label>
                    <input
                      type="number"
                      min="1"
                      max="100"
                      value={newSkill.level}
                      onChange={(e) => setNewSkill({ ...newSkill, level: e.target.value })}
                    />
                  </div>

                  <div className="form-group">
                    <label>Años de experiencia</label>
                    <input
                      type="number"
                      min="0"
                      value={newSkill.years_experience}
                      onChange={(e) =>
                        setNewSkill({ ...newSkill, years_experience: e.target.value })
                      }
                    />
                  </div>
                </div>

                <label className="checkbox-pill active" style={{ marginTop: "10px" }}>
                  <input
                    type="checkbox"
                    checked={newSkill.is_certified}
                    onChange={(e) =>
                      setNewSkill({ ...newSkill, is_certified: e.target.checked })
                    }
                  />
                  <span>Habilidad certificada</span>
                </label>

                <button className="primary-btn" onClick={addSkill} style={{ marginTop: "12px", width: "100%", justifyContent: "center" }}>
                  + Agregar habilidad
                </button>

                <div className="skills-list">
                  {skillsList.map((s, index) => (
                    <div key={index} className="skill-item">
                      <span>
                        {skillsCatalog.find((x) => x.id == s.skill || x.id == s.skill_id)?.name || s.skill_name || `Skill ID: ${s.skill}`} - {s.level}%
                      </span>
                      <button
                        onClick={() => {
                          const updated = skillsList.filter((_, i) => i !== index);
                          setSkillsList(updated);
                        }}
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* FOOTER */}
            <div className="modal-footer">
              <button className="cancel-btn" onClick={() => setProfileUser(null)}>
                Cancelar
              </button>
              <button className="primary-btn" onClick={saveProfile}>
                Guardar cambios
              </button>
            </div>
          </div>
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
        <UserReportPreviewModal 
          onClose={() => setReportModalOpen(false)}
          data={{ users, roles }}
        />
      )}
    </div>
  );
}

export default Users;