import { useEffect, useState, useRef } from "react";
import Navbar from "../../components/Navbar";
import { API_URL } from "../../services/api";
import { motion, AnimatePresence } from "framer-motion";
import toast, { Toaster } from "react-hot-toast";
import "./Profile.css";
import InteractiveBackground from "../../components/InteractiveBackground";
import { useNavigate, useLocation } from "react-router-dom";
import api from "../../services/api";
import {
  User, Mail, Phone, MapPin, Calendar, Globe,
  Briefcase, Clock, Star, Shield, Edit3, Save,
  X, Activity, Heart, Award, Camera, CheckCircle,
  TrendingUp, BookOpen, LogOut, ClipboardList, ShieldCheck
} from "lucide-react";
import AssignedVerifications from "../volunteers/AssignedVerifications";

// ─── CONSTANTES ──────────────────────────────────────────
const TABS = [
  { id: "overview",  label: "Resumen",     icon: User },
  { id: "personal",  label: "Personal",    icon: Edit3 },
  { id: "volunteer", label: "Voluntariado",icon: Heart },
  { id: "skills",    label: "Habilidades", icon: Star },
  { id: "activity",  label: "Actividad",   icon: Activity },
  
];

const CIUDADES_BO = [
  "La Paz","Cochabamba","Santa Cruz","Oruro","Potosí",
  "Sucre","Tarija","Trinidad","Cobija"
];

// ─── HELPERS ─────────────────────────────────────────────
const initials = (name = "", email = "") =>
  (name || email || "U")[0].toUpperCase();

const age = (dob) => {
  if (!dob) return null;
  const diff = Date.now() - new Date(dob).getTime();
  return Math.floor(diff / (1000 * 60 * 60 * 24 * 365.25));
};

// ─── SUBCOMPONENTS ───────────────────────────────────────
const StatBadge = ({ icon: Icon, value, label, color }) => (
  <div className="stat-badge" style={{ "--badge-color": color }}>
    <div className="stat-badge-icon"><Icon size={18} /></div>
    <div>
      <strong>{value ?? "—"}</strong>
      <span>{label}</span>
    </div>
  </div>
);

const Field = ({ label, icon: Icon, value, editing, type = "text", onChange, children }) => (
  <div className="field-group">
    <label className="field-label">
      {Icon && <Icon size={14} />}
      {label}
    </label>
    {children ? (
      children
    ) : editing ? (
      <input
        className="field-input"
        type={type}
        value={value || ""}
        onChange={(e) => onChange(e.target.value)}
        max={type === "date" ? new Date().toISOString().split("T")[0] : undefined}
      />
    ) : (
      <div className="field-value">{value || <span className="field-empty">Sin información</span>}</div>
    )}
  </div>
);

// ─── MAIN COMPONENT ──────────────────────────────────────
function Profile() {
  const [user, setUser]       = useState(null);
  const [form, setForm]       = useState({});
  const [editing, setEditing] = useState(false);
  const location = useLocation();
  const [activeTab, setActiveTab] = useState(() => {
    const params = new URLSearchParams(location.search);
    const tabParam = params.get("tab");
    if (tabParam) return tabParam;
    if (location.state?.activeTab) return location.state.activeTab;
    return "overview";
  });
  const [activity, setActivity]   = useState({ donations: [], activities: [] });
  const [coordData, setCoordData] = useState([]);
  const [loadingActivity, setLoadingActivity] = useState(false);
  const [loadingCoordData, setLoadingCoordData] = useState(false);
  const [saving, setSaving]   = useState(false);
  const [imgPreview, setImgPreview] = useState(null);
  const fileRef = useRef();
  const navigate = useNavigate();

  const token = localStorage.getItem("token");

  // ── LOAD ─────────────────────────────────────────────
  const loadProfile = async () => {
    try {
      const res = await fetch(`${API_URL}/api/users/me/`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      setUser(data);
      setForm(data);
    } catch {
      toast.error("Error al cargar el perfil");
    }
  };

  const loadActivity = async () => {
    setLoadingActivity(true);
    try {
      const res = await api.get("/my-activity/");
      setActivity(res.data || { donations: [], activities: [] });
    } catch { /* silencioso */ }
    finally { setLoadingActivity(false); }
  };

  const loadCoordData = async () => {
    setLoadingCoordData(true);
    try {
      const res = await fetch(`${API_URL}/api/coordinator/activities/`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setCoordData(data);
      }
    } catch { /* silencioso */ }
    finally { setLoadingCoordData(false); }
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { loadProfile(); }, []);
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const tabParam = params.get("tab");
    if (tabParam) {
      setActiveTab(tabParam);
    } else if (location.state?.activeTab) {
      setActiveTab(location.state.activeTab);
    }
  }, [location]);
  useEffect(() => {
    if (activeTab === "activity") loadActivity();
    if (activeTab === "coordination") loadCoordData();
  }, [activeTab]);

  // ── FORM HELPERS ─────────────────────────────────────
  const set = (field, value) => setForm(f => ({ ...f, [field]: value }));
  const setNested = (section, field, value) =>
    setForm(f => ({ ...f, [section]: { ...f[section], [field]: value } }));

  // ── AVATAR UPLOAD ────────────────────────────────────
  const handleImageChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = () => setImgPreview(reader.result);
    reader.readAsDataURL(file);
  };

  // ── SAVE ─────────────────────────────────────────────
  const handleSave = async () => {
    setSaving(true);
    const payload = {
      bio: form.bio,
      telefono: form.telefono,
      direccion: form.direccion,
      fecha_nacimiento: form.fecha_nacimiento,
      profile: {
        ciudad: form.profile?.ciudad,
        pais: form.profile?.pais || "Bolivia",
        experience_level: form.profile?.experience_level,
        available_hours_per_week: form.profile?.available_hours_per_week,
        bio: form.profile?.bio,
      },
    };
    if (form.role?.id) payload.role = form.role.id;

    const res = await fetch(`${API_URL}/api/users/me/`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    setSaving(false);

    if (!res.ok) {
      toast.error("Error: " + JSON.stringify(data));
      return;
    }
    setUser(data);
    setForm(data);
    setEditing(false);
    toast.success("Perfil actualizado correctamente");
  };

  const handleCancel = () => {
    setForm(user);
    setImgPreview(null);
    setEditing(false);
  };

  const handleLogout = () => {
    localStorage.removeItem("token");
    window.dispatchEvent(new Event("storage"));
    navigate("/login");
  };

  if (!user) return (
    <div className="profile-loading">
      <div className="loading-spinner" />
      <p>Cargando tu perfil...</p>
    </div>
  );

  const userAge = age(user.fecha_nacimiento);

  const totalHoras = activity.activities
    .filter(a => a.status === 'completed')
    .reduce((acc, curr) => acc + (curr.hours_contributed || 0), 0);
    
  const getStatusData = (status) => {
    switch (status) {
      case 'applied': return { text: 'Postulado', icon: Clock };
      case 'approved': return { text: 'Aprobado', icon: CheckCircle };
      case 'present': return { text: 'En progreso', icon: Activity };
      case 'completed': return { text: 'Completado', icon: Award };
      case 'rejected': return { text: 'Rechazado', icon: X };
      default: return { text: status, icon: CheckCircle };
    }
  };

  const isCoordinator = user.permissions?.includes("manage_activities") || user.permissions?.includes("manage_tasks");
  const isSupervisor = user.permissions?.includes("verify_help_request");
  
  const visibleTabs = [...TABS];
  if (isCoordinator) {
    visibleTabs.push({ id: "coordination", label: "Coordinación", icon: ClipboardList });
  }
  if (isSupervisor) {
    visibleTabs.push({ id: "verifications", label: "Visitas de Verificación", icon: ShieldCheck });
  }

  // ── RENDER ────────────────────────────────────────────
  return (
    <div className="profile-page">
      <InteractiveBackground />
      <Navbar />
      <Toaster position="top-right" />

      <div className="profile-layout">

        {/* ══ SIDEBAR ══════════════════════════════════════════ */}
        <motion.aside
          className="profile-sidebar"
          initial={{ opacity: 0, x: -30 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.5 }}
        >
          {/* Avatar */}
          <div className="sidebar-avatar-wrap">
            <div className="sidebar-avatar">
              {imgPreview ? (
                <img src={imgPreview} alt="preview" />
              ) : user.profile_image ? (
                <img src={user.profile_image} alt="avatar" />
              ) : (
                <span>{initials(user.username, user.email)}</span>
              )}
              {editing && (
                <button
                  className="avatar-edit-btn"
                  onClick={() => fileRef.current.click()}
                  title="Cambiar foto"
                >
                  <Camera size={14} />
                </button>
              )}
            </div>
            <input ref={fileRef} type="file" accept="image/*" hidden onChange={handleImageChange} />

            <h2 className="sidebar-name">{user.username}</h2>
            <p className="sidebar-email">{user.email}</p>

            <div className="sidebar-badges">
              {user.role?.name && (
                <span className="badge badge-role">
                  <Shield size={11} /> {user.role.name}
                </span>
              )}
              {user.is_verified && (
                <span className="badge badge-verified">
                  <CheckCircle size={11} /> Verificado
                </span>
              )}
              {user.is_active && (
                <span className="badge badge-active">● Activo</span>
              )}
            </div>
          </div>

          {/* Stats rápidos */}
          <div className="sidebar-stats">
            <StatBadge
              icon={Heart}
              value={activity.donations.length || "—"}
              label="Donaciones"
              color="#ec4899"
            />
            <StatBadge
              icon={Activity}
              value={activity.activities.length || "—"}
              label="Actividades"
              color="#14b8a6"
            />
            <StatBadge
              icon={Clock}
              value={totalHoras > 0 ? totalHoras.toFixed(1) : "0"}
              label="Horas Aportadas"
              color="#8b5cf6"
            />
            <StatBadge
              icon={Star}
              value={user.skills?.length || 0}
              label="Habilidades"
              color="#f59e0b"
            />
            {userAge && (
              <StatBadge
                icon={Calendar}
                value={userAge}
                label="Años"
                color="#3b82f6"
              />
            )}
          </div>

          {/* Navegación de tabs */}
          <nav className="sidebar-nav">
            {visibleTabs.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                className={`sidebar-nav-btn ${activeTab === id ? "active" : ""}`}
                onClick={() => setActiveTab(id)}
              >
                <Icon size={16} />
                {label}
              </button>
            ))}
          </nav>

          {/* Acciones */}
          <div className="sidebar-actions">
            {editing ? (
              <>
                <button
                  className="btn-save"
                  onClick={handleSave}
                  disabled={saving}
                >
                  <Save size={15} />
                  {saving ? "Guardando..." : "Guardar cambios"}
                </button>
                <button className="btn-cancel" onClick={handleCancel}>
                  <X size={15} />
                  Cancelar
                </button>
              </>
            ) : (
              <button className="btn-edit" onClick={() => setEditing(true)}>
                <Edit3 size={15} />
                Editar perfil
              </button>
            )}

            <button 
              className="btn-edit" 
              onClick={() => navigate("/my-active-tasks")} 
              style={{ background: "#ccfbf1", color: "#0f766e", border: "1px solid #14b8a6" }}
            >
              <ClipboardList size={15} />
              Mis Tareas Activas
            </button>

            <button 
              className="btn-edit" 
              onClick={() => navigate("/my-activity")} 
              style={{ background: "#fce7f3", color: "#be185d", border: "1px solid #ec4899" }}
            >
              <Activity size={15} />
              Mi Actividad General
            </button>

            <button className="btn-logout" onClick={handleLogout}>
              <LogOut size={15} />
              Cerrar sesión
            </button>
          </div>
        </motion.aside>

        {/* ══ MAIN CONTENT ═══════════════════════════════════════ */}
        <main className="profile-main">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.3 }}
            >

              {/* ── TAB: RESUMEN ──────────────────────────── */}
              {activeTab === "overview" && (
                <div className="tab-content">
                  <div className="tab-header">
                    <h2>Resumen del perfil</h2>
                    <p>Toda tu información en un vistazo</p>
                  </div>

                  {/* Banner de bienvenida */}
                  <div className="welcome-banner">
                    <div className="welcome-avatar">
                      {user.profile_image
                        ? <img src={user.profile_image} alt="" />
                        : <span>{initials(user.username, user.email)}</span>
                      }
                    </div>
                    <div>
                      <h3>¡Hola, {user.username}! 👋</h3>
                      <p>{user.bio || "Agrega una descripción sobre ti en la sección Personal."}</p>
                    </div>
                  </div>

                  {/* Métricas en grid */}
                  <div className="metrics-grid">
                    {[
                      { icon: Mail,      label: "Email",         val: user.email },
                      { icon: Phone,     label: "Teléfono",      val: user.telefono || "No registrado" },
                      { icon: MapPin,    label: "Ciudad",        val: user.profile?.ciudad || "No especificada" },
                      { icon: Globe,     label: "País",          val: user.profile?.pais || "Bolivia" },
                      { icon: Calendar,  label: "Fecha nac.",    val: user.fecha_nacimiento || "No registrada" },
                      { icon: Briefcase, label: "Nivel exp.",    val: user.profile?.experience_level ? `Nivel ${user.profile.experience_level}/5` : "Sin definir" },
                      { icon: Clock,     label: "Horas/semana",  val: user.profile?.available_hours_per_week ? `${user.profile.available_hours_per_week}h` : "Sin definir" },
                      { icon: Award,     label: "Habilidades",   val: `${user.skills?.length || 0} registradas` },
                    ].map((m, i) => (
                      <motion.div
                        key={i}
                        className="metric-card"
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: i * 0.06 }}
                      >
                        <div className="metric-icon"><m.icon size={18} /></div>
                        <div>
                          <span className="metric-label">{m.label}</span>
                          <strong className="metric-val">{m.val}</strong>
                        </div>
                      </motion.div>
                    ))}
                  </div>

                  {/* Skills preview */}
                  {user.skills?.length > 0 && (
                    <div className="overview-card">
                      <h3><Star size={16} /> Tus habilidades</h3>
                      <div className="skills-preview">
                        {user.skills.map((s, i) => (
                          <div key={i} className="skill-chip">
                            <span className="skill-chip-name">{s.skill_name || s.skill?.name}</span>
                            <div className="skill-chip-bar">
                              <div style={{ width: `${s.level}%`, background: "var(--primary)" }} />
                            </div>
                            <span className="skill-chip-pct">{s.level}%</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* ── TAB: PERSONAL ─────────────────────────── */}
              {activeTab === "personal" && (
                <div className="tab-content">
                  <div className="tab-header">
                    <h2>Información personal</h2>
                    <p>Datos de contacto y personales</p>
                  </div>

                  <div className="card">
                    <h3 className="card-section-title"><User size={16} /> Datos básicos</h3>
                    <div className="fields-grid">
                      <Field label="Usuario" icon={User} value={user.username} editing={false} />
                      <Field label="Correo electrónico" icon={Mail} value={form.email} editing={false} />
                      <Field
                        label="Teléfono" icon={Phone}
                        value={form.telefono} editing={editing}
                        onChange={(v) => set("telefono", v)}
                      />
                      <Field
                        label="Dirección" icon={MapPin}
                        value={form.direccion} editing={editing}
                        onChange={(v) => set("direccion", v)}
                      />
                      <Field
                        label="Fecha de nacimiento" icon={Calendar}
                        value={form.fecha_nacimiento} editing={editing}
                        type="date"
                        onChange={(v) => set("fecha_nacimiento", v)}
                      />
                      {userAge && (
                        <Field label="Edad" icon={Calendar} value={`${userAge} años`} editing={false} />
                      )}
                    </div>
                  </div>

                  <div className="card">
                    <h3 className="card-section-title"><BookOpen size={16} /> Biografía</h3>
                    {editing ? (
                      <textarea
                        className="bio-textarea"
                        value={form.bio || ""}
                        onChange={(e) => set("bio", e.target.value)}
                        placeholder="Cuéntanos sobre ti, tu experiencia y motivaciones..."
                        rows={5}
                      />
                    ) : (
                      <p className="bio-text">
                        {user.bio || <span className="field-empty">Sin biografía. Haz clic en "Editar perfil" para agregar una.</span>}
                      </p>
                    )}
                  </div>
                </div>
              )}

              {/* ── TAB: VOLUNTARIADO ─────────────────────── */}
              {activeTab === "volunteer" && (
                <div className="tab-content">
                  <div className="tab-header">
                    <h2>Perfil de voluntariado</h2>
                    <p>Configuración de disponibilidad y ubicación</p>
                  </div>

                  <div className="card">
                    <h3 className="card-section-title"><MapPin size={16} /> Ubicación</h3>
                    <div className="fields-grid">
                      <Field label="Ciudad" icon={MapPin}>
                        {editing ? (
                          <select
                            className="field-input"
                            value={form.profile?.ciudad || ""}
                            onChange={(e) => setNested("profile", "ciudad", e.target.value)}
                          >
                            <option value="">Selecciona ciudad</option>
                            {CIUDADES_BO.map(c => (
                              <option key={c} value={c}>{c}</option>
                            ))}
                          </select>
                        ) : (
                          <div className="field-value">{user.profile?.ciudad || <span className="field-empty">Sin ciudad</span>}</div>
                        )}
                      </Field>
                      <Field label="País" icon={Globe} value="Bolivia" editing={false} />
                    </div>
                  </div>

                  <div className="card">
                    <h3 className="card-section-title"><Clock size={16} /> Disponibilidad</h3>
                    <div className="fields-grid">
                      <div className="field-group">
                        <label className="field-label"><Briefcase size={14} /> Nivel de experiencia (1–5)</label>
                        {editing ? (
                          <div className="exp-level-picker">
                            {[1,2,3,4,5].map(n => (
                              <button
                                key={n}
                                type="button"
                                className={`exp-btn ${(form.profile?.experience_level || 0) >= n ? "active" : ""}`}
                                onClick={() => setNested("profile", "experience_level", n)}
                              >
                                {n}
                              </button>
                            ))}
                          </div>
                        ) : (
                          <div className="field-value">
                            {user.profile?.experience_level
                              ? `Nivel ${user.profile.experience_level} / 5`
                              : <span className="field-empty">Sin definir</span>}
                          </div>
                        )}
                      </div>

                      <Field
                        label="Horas disponibles por semana" icon={Clock}
                        value={form.profile?.available_hours_per_week}
                        editing={editing} type="number"
                        onChange={(v) => setNested("profile", "available_hours_per_week", Math.min(168, Math.max(0, Number(v))))}
                      />
                    </div>
                  </div>

                  {/* Barra visual de disponibilidad */}
                  {user.profile?.available_hours_per_week && (
                    <div className="card availability-visual">
                      <h3 className="card-section-title"><TrendingUp size={16} /> Disponibilidad semanal</h3>
                      <div className="avail-bar-wrap">
                        <div className="avail-bar-bg">
                          <motion.div
                            className="avail-bar-fill"
                            initial={{ width: 0 }}
                            animate={{ width: `${Math.min((user.profile.available_hours_per_week / 40) * 100, 100)}%` }}
                            transition={{ duration: 1 }}
                          />
                        </div>
                        <span>{user.profile.available_hours_per_week}h / semana</span>
                      </div>
                      <p className="avail-hint">
                        {user.profile.available_hours_per_week >= 20
                          ? "🔥 Alta disponibilidad — eres un gran candidato para proyectos intensivos"
                          : user.profile.available_hours_per_week >= 8
                          ? "✅ Disponibilidad media — puedes participar en actividades regulares"
                          : "⏱️ Baja disponibilidad — ideal para actividades puntuales"}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* ── TAB: HABILIDADES ──────────────────────── */}
              {activeTab === "skills" && (
                <div className="tab-content">
                  <div className="tab-header">
                    <h2>Habilidades registradas</h2>
                    <p>Competencias y nivel de experiencia por área</p>
                  </div>

                  {user.skills?.length === 0 ? (
                    <div className="empty-state-card">
                      <Star size={40} opacity={0.3} />
                      <h3>Sin habilidades registradas</h3>
                      <p>Un administrador puede agregar habilidades a tu perfil durante el proceso de entrevista.</p>
                    </div>
                  ) : (
                    <div className="skills-grid">
                      {user.skills.map((s, i) => (
                        <motion.div
                          key={i}
                          className="skill-card"
                          initial={{ opacity: 0, y: 20 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: i * 0.08 }}
                          whileHover={{ y: -4 }}
                        >
                          <div className="skill-card-header">
                            <span className="skill-name">{s.skill_name || s.skill?.name}</span>
                            {s.is_certified && (
                              <span className="certified-badge">
                                <CheckCircle size={11} /> Certificado
                              </span>
                            )}
                          </div>

                          <div className="skill-bar-wrap">
                            <div className="skill-bar-bg">
                              <motion.div
                                className="skill-bar-fill"
                                initial={{ width: 0 }}
                                animate={{ width: `${s.level}%` }}
                                transition={{ duration: 0.8, delay: i * 0.08 }}
                                style={{
                                  background: s.level >= 80
                                    ? "linear-gradient(90deg, #14b8a6, #10b981)"
                                    : s.level >= 50
                                    ? "linear-gradient(90deg, #3b82f6, #60a5fa)"
                                    : "linear-gradient(90deg, #f59e0b, #fbbf24)"
                                }}
                              />
                            </div>
                            <span className="skill-pct">{s.level}%</span>
                          </div>

                          <div className="skill-meta">
                            <span><Clock size={12} /> {s.years_experience} {s.years_experience === 1 ? "año" : "años"} de exp.</span>
                          </div>
                        </motion.div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* ── TAB: ACTIVIDAD ────────────────────────── */}
              {activeTab === "activity" && (
                <div className="tab-content">
                  <div className="tab-header">
                    <h2>Mi actividad</h2>
                    <p>Historial de donaciones y postulaciones</p>
                  </div>

                  {loadingActivity ? (
                    <div className="loading-state"><div className="loading-spinner small" /></div>
                  ) : (
                    <>
                      {/* Donaciones */}
                      <div className="activity-section">
                        <h3 className="activity-section-title">
                          <Heart size={16} /> Donaciones realizadas
                          <span className="count-badge">{activity.donations.length}</span>
                        </h3>
                        {activity.donations.length === 0 ? (
                          <div className="empty-mini">Sin donaciones aún</div>
                        ) : (
                          <div className="activity-list">
                            {activity.donations.map((d, i) => (
                              <motion.div
                                key={i}
                                className="activity-item"
                                initial={{ opacity: 0, x: -10 }}
                                animate={{ opacity: 1, x: 0 }}
                                transition={{ delay: i * 0.06 }}
                              >
                                <div className="activity-item-icon donation">
                                  <Heart size={16} />
                                </div>
                                <div className="activity-item-info">
                                  <strong>{d.campaign || "Donación general"}</strong>
                                  <span>{new Date(d.created_at).toLocaleDateString("es-ES")}</span>
                                </div>
                                <div className="activity-item-meta">
                                  <span className="money-badge">{d.money_amount || 0} Bs</span>
                                  {(() => {
                                    const { text, icon: StatusIcon } = getStatusData(d.status);
                                    return (
                                      <span className={`status-dot ${d.status}`}>
                                        <StatusIcon size={12} /> {text}
                                      </span>
                                    );
                                  })()}
                                </div>
                              </motion.div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Postulaciones */}
                      <div className="activity-section">
                        <h3 className="activity-section-title">
                          <Activity size={16} /> Postulaciones a actividades
                          <span className="count-badge">{activity.activities.length}</span>
                        </h3>
                        {activity.activities.length === 0 ? (
                          <div className="empty-mini">Sin postulaciones aún</div>
                        ) : (
                          <div className="activity-list">
                            {activity.activities.map((a, i) => (
                              <motion.div
                                key={i}
                                className="activity-item"
                                initial={{ opacity: 0, x: -10 }}
                                animate={{ opacity: 1, x: 0 }}
                                transition={{ delay: i * 0.06 }}
                              >
                                <div className="activity-item-icon volunteer">
                                  <Activity size={16} />
                                </div>
                                <div className="activity-item-info">
                                  <strong>{a.activity}</strong>
                                  <span>{a.campaign} · {new Date(a.applied_at).toLocaleDateString("es-ES")}</span>
                                  {a.status === 'completed' && (
                                    <span style={{color: '#10b981', fontSize: '0.8rem', fontWeight: 600, display: 'flex', alignItems: 'center', marginTop: '4px'}}>
                                      <Clock size={12} style={{marginRight: '4px'}}/>
                                      {a.hours_contributed} horas aportadas
                                    </span>
                                  )}
                                </div>
                                {(() => {
                                  const { text, icon: StatusIcon } = getStatusData(a.status);
                                  return (
                                    <span className={`status-dot ${a.status}`}>
                                      <StatusIcon size={12} /> {text}
                                    </span>
                                  );
                                })()}
                              </motion.div>
                            ))}
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* ── TAB: COORDINACIÓN ──────────────────────── */}
              {activeTab === "coordination" && isCoordinator && (
                <div className="tab-content">
                  <div className="tab-header">
                    <h2>Panel de Coordinación</h2>
                    <p>Resumen analítico de las actividades a tu cargo</p>
                  </div>

                  {loadingCoordData ? (
                    <div className="loading-state"><div className="loading-spinner small" /></div>
                  ) : coordData.length === 0 ? (
                    <div className="empty-state-card">
                      <ClipboardList size={40} opacity={0.3} />
                      <h3>Sin actividades asignadas</h3>
                      <p>No tienes actividades bajo tu coordinación actualmente.</p>
                    </div>
                  ) : (
                    <>
                      {/* Métricas Globales */}
                      <div className="metrics-grid" style={{ marginBottom: "20px" }}>
                        <motion.div className="metric-card" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
                          <div className="metric-icon" style={{ background: "#e0f2fe", color: "#0ea5e9" }}><ClipboardList size={18} /></div>
                          <div>
                            <span className="metric-label">Actividades</span>
                            <strong className="metric-val">{coordData.length}</strong>
                          </div>
                        </motion.div>
                        <motion.div className="metric-card" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}>
                          <div className="metric-icon" style={{ background: "#fce7f3", color: "#ec4899" }}><User size={18} /></div>
                          <div>
                            <span className="metric-label">Voluntarios</span>
                            <strong className="metric-val">
                              {coordData.reduce((acc, curr) => acc + (curr.volunteers?.length || 0), 0)}
                            </strong>
                          </div>
                        </motion.div>
                        <motion.div className="metric-card" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }}>
                          <div className="metric-icon" style={{ background: "#dcfce7", color: "#10b981" }}><Clock size={18} /></div>
                          <div>
                            <span className="metric-label">En Progreso</span>
                            <strong className="metric-val">
                              {coordData.reduce((acc, curr) => acc + (curr.volunteers?.filter(v => v.status === "present").length || 0), 0)}
                            </strong>
                          </div>
                        </motion.div>
                        <motion.div className="metric-card" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }}>
                          <div className="metric-icon" style={{ background: "#fef3c7", color: "#f59e0b" }}><Award size={18} /></div>
                          <div>
                            <span className="metric-label">Finalizados</span>
                            <strong className="metric-val">
                              {coordData.reduce((acc, curr) => acc + (curr.volunteers?.filter(v => v.status === "completed").length || 0), 0)}
                            </strong>
                          </div>
                        </motion.div>
                      </div>

                      {/* Lista Analítica de Actividades */}
                      <div className="card">
                        <h3 className="card-section-title"><Activity size={16} /> Desglose por Actividad</h3>
                        <div className="skills-grid">
                          {coordData.map((activity, i) => {
                            const total = activity.volunteers?.length || 0;
                            const completed = activity.volunteers?.filter(v => v.status === "completed").length || 0;
                            const progress = total > 0 ? (completed / total) * 100 : 0;
                            
                            return (
                              <motion.div key={activity.id} className="skill-card" initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: i * 0.1 }}>
                                <div className="skill-card-header">
                                  <span className="skill-name">{activity.title}</span>
                                  <span className="certified-badge" style={{ background: "#f1f5f9", color: "#475569" }}>
                                    {new Date(activity.date).toLocaleDateString()}
                                  </span>
                                </div>
                                <p style={{ fontSize: "0.85rem", color: "var(--text-light)", marginBottom: "12px", marginTop: "-4px" }}>
                                  {activity.campaign_title}
                                </p>
                                
                                <div className="skill-bar-wrap">
                                  <div className="skill-bar-bg">
                                    <motion.div 
                                      className="skill-bar-fill" 
                                      initial={{ width: 0 }} 
                                      animate={{ width: `${progress}%` }} 
                                      style={{ background: progress === 100 ? "linear-gradient(90deg, #10b981, #059669)" : "linear-gradient(90deg, #3b82f6, #2563eb)" }}
                                    />
                                  </div>
                                  <span className="skill-pct">{Math.round(progress)}% Listo</span>
                                </div>
                                
                                <div className="skill-meta" style={{ marginTop: "12px", display: "flex", justifyContent: "space-between" }}>
                                  <span><User size={12} /> {total} Inscritos</span>
                                  <span><CheckCircle size={12} /> {completed} Logrados</span>
                                </div>
                              </motion.div>
                            );
                          })}
                        </div>
                        <div style={{ marginTop: "20px", textAlign: "right" }}>
                          <button className="btn-primary" onClick={() => navigate("/coordinator")} style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                            <MapPin size={16} />
                            Ir al Panel de QRs
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* ── TAB: VISITAS DE VERIFICACIÓN ────────────── */}
              {activeTab === "verifications" && isSupervisor && (
                <div className="tab-content">
                  <div className="tab-header">
                    <h2>Visitas de Verificación</h2>
                    <p>Gestiona y reporta sobre tus visitas de inspección asignadas en terreno.</p>
                  </div>
                  <AssignedVerifications isEmbed={true} />
                </div>
              )}

            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </div>
  );
}

export default Profile;