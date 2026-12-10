import React, { useEffect, useState } from "react";
import {
  MapPin,
  Users,
  Calendar,
  Star,
  CheckCircle,
  AlertCircle,
  Briefcase,
  Search,
  Filter,
  Loader2,
  Eye,
  Sparkles,
  SlidersHorizontal,
  Info,
  ThumbsUp,
  X,
  LogIn,
  UserPlus,
  Lock,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import Navbar from "../../components/Navbar";
import InteractiveBackground from "../../components/InteractiveBackground";
import { getTasks, applyTask, recommendTasks } from "../../services/TaskService";
import { getCurrentUser } from "../../services/authService";
import TaskDetailModal from "../../components/Tasks/TaskDetailModal";
import "./ExploreTasks.css";

function ExploreTasks() {
  const navigate = useNavigate();

  const [tasks, setTasks] = useState([]);
  const [toast, setToast] = useState(null);
  const [applyingTaskId, setApplyingTaskId] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedTask, setSelectedTask] = useState(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);

  // Auth guard modal (shown when unauth user tries to interact)
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authModalContext, setAuthModalContext] = useState("apply"); // "apply" | "recommend"

  // User Profile & Skills comparison
  const [userProfile, setUserProfile] = useState(null);

  // Agent mode
  const [agentMode, setAgentMode] = useState(false);
  const [agentLoading, setAgentLoading] = useState(false);
  const [scanning, setScanning] = useState(false);

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [cityFilter, setCityFilter] = useState("all");
  const [sortBy, setSortBy] = useState("default");

  const token = localStorage.getItem("token");
  const isLoggedIn = !!token;

  let permissions = [];
  try {
    permissions = JSON.parse(localStorage.getItem("userPermissions") || "[]");
  } catch (e) {
    permissions = [];
  }
  const canApplyTasks = permissions.includes("apply_tasks");

  useEffect(() => {
    loadTasks();
    if (isLoggedIn) loadUserProfile();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const showToastMessage = (message, type = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  const loadUserProfile = async () => {
    try {
      const data = await getCurrentUser(token);
      if (data) setUserProfile(data);
    } catch (error) {
      console.error("Error al cargar perfil:", error);
    }
  };

  const loadTasks = async () => {
    setIsLoading(true);
    setAgentMode(false);
    try {
      const data = await getTasks();
      const visible = data.filter(
        (t) => t.status === "open" || t.status === "in_progress"
      );
      setTasks(visible);
    } catch (error) {
      console.error("Error cargando tareas", error);
      showToastMessage("Error al cargar las tareas", "error");
    } finally {
      setIsLoading(false);
    }
  };

  const handleRecommend = async () => {
    if (!isLoggedIn) {
      setAuthModalContext("recommend");
      setShowAuthModal(true);
      return;
    }
    setScanning(true);
    setAgentLoading(true);
    setTimeout(async () => {
      try {
        const data = await recommendTasks();
        setTasks(data);
        setAgentMode(true);
        showToastMessage("🤖 ¡Tareas ordenadas por compatibilidad con tu perfil!", "success");
      } catch (err) {
        showToastMessage("Error al obtener recomendaciones.", "error");
      } finally {
        setAgentLoading(false);
        setScanning(false);
      }
    }, 1200);
  };

  const handleApply = async (taskId) => {
    if (!isLoggedIn) {
      setAuthModalContext("apply");
      setShowAuthModal(true);
      return;
    }
    if (!canApplyTasks) {
      showToastMessage(
        "Necesitas el permiso 'apply_tasks' para postularte. Contacta al coordinador.",
        "error"
      );
      return;
    }
    try {
      setApplyingTaskId(taskId);
      const response = await applyTask(taskId);
      if (response.error) {
        showToastMessage(response.error, "error");
      } else {
        showToastMessage(response.message || "¡Te has postulado con éxito a la tarea!", "success");
        setIsDetailOpen(false);
        loadTasks();
      }
    } catch (error) {
      if (error.response?.data?.error) {
        showToastMessage(error.response.data.error, "error");
      } else {
        showToastMessage("Error al postularte. Inténtalo de nuevo.", "error");
      }
    } finally {
      setApplyingTaskId(null);
    }
  };

  const openDetail = (task) => {
    setSelectedTask(task);
    setIsDetailOpen(true);
  };

  const userHasSkill = (skillId, skillName) => {
    if (!userProfile || !userProfile.skills) return false;
    return userProfile.skills.some(
      (us) =>
        us.skill === skillId ||
        (us.skill_name &&
          us.skill_name.toLowerCase().trim() === skillName.toLowerCase().trim())
    );
  };

  // ── FILTER + SORT ──────────────────────────────────────────
  const filteredTasks = tasks.filter((t) => {
    const matchesSearch =
      t.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (t.description && t.description.toLowerCase().includes(searchQuery.toLowerCase()));
    const matchesPriority = priorityFilter === "all" || t.priority === priorityFilter;
    const taskCity = (t.city || "Remoto").toLowerCase();
    const matchesCity = cityFilter === "all" || taskCity.includes(cityFilter.toLowerCase());
    return matchesSearch && matchesPriority && matchesCity;
  });

  const sortedTasks = [...filteredTasks].sort((a, b) => {
    if (sortBy === "score" && agentMode) return (b.agent_score || 0) - (a.agent_score || 0);
    if (sortBy === "date") return new Date(b.created_at || 0) - new Date(a.created_at || 0);
    if (sortBy === "volunteers") return (b.current_volunteers || 0) - (a.current_volunteers || 0);
    return 0;
  });

  const uniqueCities = Array.from(new Set(tasks.map((t) => t.city || "Remoto"))).sort();
  const heroTask = sortedTasks.find((t) => t.priority === "urgent" || t.priority === "high") || sortedTasks[0] || null;
  const remainingTasks = heroTask ? sortedTasks.filter((t) => t.id !== heroTask.id) : [];
  const priorityLabel = { low: "Baja", medium: "Media", high: "Alta", urgent: "Urgente" };
  const urgentCount = tasks.filter((t) => t.priority === "urgent").length;
  const openCount = tasks.length;
  const recommendedCount = tasks.filter((t) => t.is_recommended || (t.agent_score && t.agent_score >= 70)).length;

  // Render apply button — smart flow based on auth state
  const renderApplyButton = (task, variant = "card") => {
    const isHero = variant === "hero";
    const btnClass = isHero ? "btn-primary apply-hero-btn" : "btn-secondary apply-btn";

    if (!isLoggedIn) {
      return (
        <button
          onClick={() => { setAuthModalContext("apply"); setShowAuthModal(true); }}
          className={`${btnClass} auth-cta-btn`}
        >
          <LogIn size={isHero ? 20 : 16} />
          {isHero ? "Iniciar sesión para postularme" : "Iniciar sesión"}
        </button>
      );
    }

    if (!canApplyTasks) {
      return (
        <div className="lock-tooltip-container">
          <button className={`${btnClass} disabled-lock`} disabled>
            <Lock size={isHero ? 18 : 14} /> Sin Permiso
          </button>
          <span className={`lock-tooltip-bubble ${isHero ? "" : "card-tooltip"}`}>
            <Info size={12} style={{ marginRight: 4 }} />
            Contacta al coordinador para obtener acceso.
          </span>
        </div>
      );
    }

    const currentUserId = userProfile?.id;
    const myApplication = currentUserId
      ? task.volunteers?.find((v) => Number(v.volunteer) === Number(currentUserId))
      : null;

    if (myApplication) {
      const statusLabels = {
        pending: "Postulación enviada",
        accepted: "Ya aceptado",
        in_progress: "En progreso",
        completed: "Completada",
        invited: "Invitado",
      };
      return (
        <button className={`${btnClass} disabled-lock`} disabled>
          <CheckCircle size={isHero ? 18 : 15} />
          {statusLabels[myApplication.status] || "Ya postulado"}
        </button>
      );
    }

    const isApplying = applyingTaskId === task.id;
    return (
      <button onClick={() => handleApply(task.id)} className={btnClass} disabled={isApplying}>
        <Briefcase size={isHero ? 20 : 16} />
        {isApplying ? "Postulando..." : isHero ? "Postularme Ahora" : "Postularme"}
      </button>
    );
  };

  return (
    <div className="explore">
      <InteractiveBackground />
      <Navbar />

      {/* AUTH MODAL */}
      {showAuthModal && (
        <div className="auth-modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) setShowAuthModal(false); }}>
          <div className="auth-modal-card">
            <button className="auth-modal-close" onClick={() => setShowAuthModal(false)}>
              <X size={20} />
            </button>

            <div className="auth-modal-icon-ring">
              {authModalContext === "apply" ? <Briefcase size={28} /> : <Sparkles size={28} />}
            </div>

            <h2>
              {authModalContext === "apply"
                ? "¡Únete como voluntario!"
                : "Personaliza tus recomendaciones"}
            </h2>
            <p>
              {authModalContext === "apply"
                ? "Para postularte a esta tarea de voluntariado necesitas tener una cuenta. Es gratis y solo toma un minuto."
                : "Inicia sesión para que nuestra IA analice tu perfil y te recomiende las tareas más afines a tus habilidades."}
            </p>

            <div className="auth-modal-actions">
              <button
                className="auth-modal-btn-primary"
                onClick={() => navigate("/login")}
              >
                <LogIn size={18} /> Iniciar Sesión
              </button>
              <button
                className="auth-modal-btn-secondary"
                onClick={() => navigate("/register")}
              >
                <UserPlus size={18} /> Crear Cuenta Gratis
              </button>
            </div>

            <p className="auth-modal-note">
              ¿Solo quieres explorar? Puedes seguir viendo las tareas sin iniciar sesión.
            </p>
          </div>
        </div>
      )}

      {/* PUBLIC WELCOME BANNER — only for guests */}
      {!isLoggedIn && !isLoading && tasks.length > 0 && (
        <div className="public-welcome-banner">
          <div className="public-welcome-inner">
            <span className="public-welcome-emoji">🌟</span>
            <div>
              <strong>Explora nuestras oportunidades de voluntariado</strong>
              <span>Puedes ver todas las tareas libremente. Para participar, necesitas crear una cuenta.</span>
            </div>
            <div className="public-welcome-actions">
              <button className="welcome-btn-login" onClick={() => navigate("/login")}>
                <LogIn size={15} /> Iniciar sesión
              </button>
              <button className="welcome-btn-register" onClick={() => navigate("/register")}>
                <UserPlus size={15} /> Registrarse
              </button>
            </div>
          </div>
        </div>
      )}

      {/* HERO SECTION */}
      {!isLoading && heroTask && (
        <section className="hero hero-task animate-fade-in">
          <div className="hero-content glass-hero-task-card">
            {agentMode && heroTask.agent_score !== undefined && (
              <div className="agent-hero-score glow-purple">
                <Sparkles size={14} />
                <span>{heroTask.agent_score}% de compatibilidad IA</span>
              </div>
            )}
            <span className={`badge-highlight ${heroTask.priority === "urgent" ? "pulse-badge" : "featured-badge"}`}>
              {heroTask.priority === "urgent" ? "Tarea Urgente" : "Tarea Destacada"}
            </span>
            <h1>{heroTask.title}</h1>
            <p className="hero-task-desc">{heroTask.description?.slice(0, 180)}...</p>

            <div className="hero-info">
              <span><MapPin size={15} /> {heroTask.city || "Remoto"}</span>
              <span><Users size={15} /> {heroTask.current_volunteers} / {heroTask.required_volunteers} Voluntarios</span>
              {heroTask.scheduled_date && (
                <span><Calendar size={15} /> {new Date(heroTask.scheduled_date).toLocaleDateString()}</span>
              )}
            </div>

            <div className="hero-cta-row">
              {renderApplyButton(heroTask, "hero")}
              <button onClick={() => openDetail(heroTask)} className="btn-detail-hero">
                <Eye size={16} /> Detalles de Tarea
              </button>
            </div>
          </div>
        </section>
      )}

      {/* MAIN SECTION */}
      <section className="campaigns-section tasks-section">
        {/* STATS */}
        <div className="stats-row animate-fade-in">
          <div className="stat-card">
            <div className="stat-icon-wrapper blue"><Briefcase size={20} /></div>
            <div className="stat-info">
              <span className="stat-val">{openCount}</span>
              <span className="stat-lbl">Tareas Disponibles</span>
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-icon-wrapper red"><AlertCircle size={20} /></div>
            <div className="stat-info">
              <span className="stat-val">{urgentCount}</span>
              <span className="stat-lbl">Tareas Urgentes</span>
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-icon-wrapper purple"><Sparkles size={20} /></div>
            <div className="stat-info">
              <span className="stat-val">{isLoggedIn && agentMode ? recommendedCount : isLoggedIn ? "—" : "—"}</span>
              <span className="stat-lbl">
                {isLoggedIn ? "Compatibles con tu Perfil" : "Inicia sesión para ver tu match"}
              </span>
            </div>
          </div>
        </div>

        <div className="section-header">
          <div className="section-title-row">
            <h2>
              {agentMode ? (
                <><Sparkles size={22} className="sparkle-icon" /> Tareas Recomendadas por IA</>
              ) : "Explorar tareas disponibles"}
            </h2>
            {agentMode && (
              <button className="btn-reset-agent" onClick={loadTasks}>
                Ver todas las tareas
              </button>
            )}
          </div>

          {/* TOOLBAR */}
          <div className="filters-container">
            <div className="search-box">
              <Search size={18} className="search-icon" />
              <input
                type="text"
                placeholder="Buscar por título, descripción o habilidad..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery && (
                <button className="clear-search" onClick={() => setSearchQuery("")}>
                  <X size={16} />
                </button>
              )}
            </div>

            <div className="filter-group">
              <div className="select-wrapper">
                <Filter size={15} className="select-icon" />
                <select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)} className="filter-select">
                  <option value="all">Todas las prioridades</option>
                  <option value="urgent">Urgente</option>
                  <option value="high">Alta</option>
                  <option value="medium">Media</option>
                  <option value="low">Baja</option>
                </select>
              </div>

              <div className="select-wrapper">
                <MapPin size={15} className="select-icon" />
                <select value={cityFilter} onChange={(e) => setCityFilter(e.target.value)} className="filter-select">
                  <option value="all">Todas las ubicaciones</option>
                  {uniqueCities.map((city) => (
                    <option key={city} value={city}>{city}</option>
                  ))}
                </select>
              </div>

              <div className="select-wrapper">
                <SlidersHorizontal size={15} className="select-icon" />
                <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} className="filter-select">
                  <option value="default">Orden por defecto</option>
                  {agentMode && <option value="score">Mayor compatibilidad</option>}
                  <option value="date">Más recientes</option>
                  <option value="volunteers">Mayor demanda</option>
                </select>
              </div>
            </div>

            {/* AI RECOMMEND BUTTON */}
            <button
              className={`btn-agent-recommend ${agentMode ? "active" : ""} ${agentLoading ? "loading" : ""}`}
              onClick={agentMode ? loadTasks : handleRecommend}
              disabled={agentLoading}
            >
              {agentLoading ? (
                <><Loader2 size={16} className="spinner-icon animate-spin" /> Analizando perfil...</>
              ) : agentMode ? (
                <><CheckCircle size={16} /> Modo IA Activo</>
              ) : !isLoggedIn ? (
                <><Sparkles size={16} /> Recomendaciones IA</>
              ) : (
                <><Sparkles size={16} /> Recomendar para mí</>
              )}
            </button>
          </div>
        </div>

        {/* SCANNING VIEW */}
        {scanning ? (
          <div className="scanning-view glass-card animate-fade-in">
            <div className="scan-radar-wrapper">
              <div className="radar-circle" />
              <Sparkles className="radar-ai-icon" size={32} />
            </div>
            <h3>Agente IA analizando habilidades</h3>
            <p>Cruzando ubicaciones, experiencia y habilidades registradas en tu perfil con la base de datos de voluntariados...</p>
          </div>
        ) : isLoading ? (
          <div className="loading-state">
            <Loader2 className="spinner" size={48} />
            <p>Cargando tareas de ayuda disponibles...</p>
          </div>
        ) : (
          <>
            {agentMode && (
              <div className="agent-banner animate-fade-in">
                <Sparkles size={18} />
                <p>Las tareas se han ordenado con algoritmos inteligentes. Las que muestran el badge <strong>⭐ Recomendada</strong> tienen alta compatibilidad.</p>
              </div>
            )}

            <div className="campaign-grid">
              {remainingTasks.map((t) => {
                const progress = t.required_volunteers
                  ? (t.current_volunteers / t.required_volunteers) * 100
                  : 0;
                const isRecommended = agentMode && t.is_recommended;

                return (
                  <div
                    className={`campaign-card glass-card task-card-item ${isRecommended ? "agent-recommended-card glow-glow" : ""}`}
                    key={t.id}
                  >
                    <div className="card-content">
                      <div className="task-header-badge">
                        <span className={`priority-badge priority-${t.priority}`}>
                          {priorityLabel[t.priority] || "Media"}
                        </span>
                        {agentMode && t.agent_score !== undefined && (
                          <span className={`agent-score-badge ${t.is_recommended ? "recommended" : ""}`}>
                            {t.is_recommended && <Star size={11} style={{ marginRight: 3 }} />}
                            {t.agent_score}% Match
                          </span>
                        )}
                      </div>

                      <h3>{t.title}</h3>
                      <p className="task-desc">{t.description?.slice(0, 110)}...</p>

                      {agentMode && t.agent_breakdown && (
                        <div className="agent-reasoning-bubble animate-fade-in">
                          <div className="bot-avatar-badge">🤖 IA</div>
                          <div className="bubble-text">
                            {t.agent_breakdown.map((line, i) => (
                              <span key={i} className="breakdown-text-line">{line}</span>
                            ))}
                          </div>
                        </div>
                      )}

                      {t.required_skills_data && t.required_skills_data.length > 0 && (
                        <div className="skills-mini-list">
                          {t.required_skills_data.map((skill) => {
                            const match = userHasSkill(skill.id, skill.name);
                            return (
                              <span
                                key={skill.id}
                                className={`skill-badge-item ${match ? "matched-skill-glow" : ""}`}
                              >
                                {match && <ThumbsUp size={10} style={{ marginRight: 3 }} />}
                                {skill.name}
                                {match && " ✓"}
                              </span>
                            );
                          })}
                        </div>
                      )}

                      <div className="card-bottom">
                        <div className="meta">
                          <span><MapPin size={14} /> {t.city || "Remoto"}</span>
                          {t.scheduled_date && (
                            <span><Calendar size={14} /> {new Date(t.scheduled_date).toLocaleDateString()}</span>
                          )}
                        </div>

                        <div className="progress-bar-container">
                          <div className="progress-info">
                            <span className="progress-label">Llenado de Cupos</span>
                            <span className="progress-stats"><Users size={12} /> {t.current_volunteers} / {t.required_volunteers}</span>
                          </div>
                          <div className="progress-bar">
                            <div className="progress" style={{ width: `${Math.min(progress, 100)}%` }} />
                          </div>
                        </div>
                      </div>

                      <div className="card-action-row">
                        <button onClick={() => openDetail(t)} className="btn-detail-sm">
                          <Eye size={14} /> Ver Más
                        </button>
                        {renderApplyButton(t, "card")}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {sortedTasks.length === 0 && (
              <div className="no-tasks-found glass-empty-state">
                <AlertCircle size={48} className="empty-icon" />
                <h3>No se encontraron tareas</h3>
                <p>Prueba a limpiar tus filtros o cambiar la búsqueda.</p>
                {(searchQuery !== "" || priorityFilter !== "all" || cityFilter !== "all") && (
                  <button
                    className="clear-filters-btn"
                    onClick={() => { setSearchQuery(""); setPriorityFilter("all"); setCityFilter("all"); }}
                  >
                    Limpiar filtros
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </section>

      <footer className="footer">
        <h3>Fundación Solidaria</h3>
        <p>Conectando ayuda con quienes más lo necesitan</p>
        <span className="copyright">© 2026 Fundación Solidaria Bolivia. Todos los derechos reservados.</span>
      </footer>

      {toast && (
        <div className={`toast-notification ${toast.type}`}>
          {toast.type === "success"
            ? <CheckCircle size={18} className="toast-icon success" />
            : <AlertCircle size={18} className="toast-icon error" />}
          <span>{toast.message}</span>
        </div>
      )}

      <TaskDetailModal
        isOpen={isDetailOpen}
        onClose={() => setIsDetailOpen(false)}
        task={selectedTask}
        isAdminMode={false}
      />
    </div>
  );
}

export default ExploreTasks;
