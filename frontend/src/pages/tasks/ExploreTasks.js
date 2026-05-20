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
  SlidersHorizontal
} from "lucide-react";
import Navbar from "../../components/Navbar";
import InteractiveBackground from "../../components/InteractiveBackground";
import { getTasks, applyTask, recommendTasks } from "../../services/TaskService";
import TaskDetailModal from "../../components/Tasks/TaskDetailModal";
import "./ExploreTasks.css";

function ExploreTasks() {
  const [tasks, setTasks]           = useState([]);
  const [toast, setToast]           = useState(null);
  const [isLoading, setIsLoading]   = useState(true);
  const [selectedTask, setSelectedTask] = useState(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);

  // Agent mode
  const [agentMode, setAgentMode]     = useState(false);  // true = showing AI recommendations
  const [agentLoading, setAgentLoading] = useState(false);

  // Filters
  const [searchQuery, setSearchQuery]     = useState("");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [cityFilter, setCityFilter]         = useState("all");
  const [sortBy, setSortBy]                 = useState("default"); // default | score | date | volunteers

  useEffect(() => {
    loadTasks();
  }, []);

  const showToastMessage = (message, type = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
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
    const token = localStorage.getItem("token");
    if (!token) {
      showToastMessage("Debes iniciar sesión para obtener recomendaciones personalizadas", "error");
      return;
    }
    setAgentLoading(true);
    try {
      const data = await recommendTasks();
      setTasks(data);
      setAgentMode(true);
      showToastMessage("🤖 ¡Tareas ordenadas por compatibilidad con tu perfil!", "success");
    } catch (err) {
      showToastMessage("Error al obtener recomendaciones. Verifica que hayas iniciado sesión.", "error");
    } finally {
      setAgentLoading(false);
    }
  };

  const handleApply = async (taskId) => {
    try {
      const token = localStorage.getItem("token");
      if (!token) {
        showToastMessage("Debes iniciar sesión para postularte", "error");
        return;
      }
      const response = await applyTask(taskId);
      if (response.error) {
        showToastMessage(response.error, "error");
      } else {
        showToastMessage("¡Te has postulado con éxito!", "success");
        setIsDetailOpen(false);
        loadTasks();
      }
    } catch (error) {
      if (error.response?.data?.error) {
        showToastMessage(error.response.data.error, "error");
      } else {
        showToastMessage("Error al postularte. Inténtalo de nuevo.", "error");
      }
    }
  };

  const openDetail = (task) => {
    setSelectedTask(task);
    setIsDetailOpen(true);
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
    // default: keep original order (already sorted by priority if agent, or DB order)
    return 0;
  });

  const uniqueCities = Array.from(new Set(tasks.map(t => t.city || "Remoto"))).sort();

  const heroTask = sortedTasks.find(t => t.priority === "urgent" || t.priority === "high") || sortedTasks[0] || null;
  const remainingTasks = heroTask ? sortedTasks.filter(t => t.id !== heroTask.id) : [];

  const priorityLabel = { low: "Baja", medium: "Media", high: "Alta", urgent: "Urgente" };

  return (
    <div className="explore">
      <InteractiveBackground />
      <Navbar />

      {/* HERO */}
      {!isLoading && heroTask && (
        <section className="hero hero-task">
          <div className="hero-content glass-hero">
            {agentMode && heroTask.agent_score !== undefined && (
              <div className="agent-hero-score">
                <Sparkles size={16} />
                {heroTask.agent_score}% compatibilidad
              </div>
            )}
            <span className={`badge ${heroTask.priority === "urgent" ? "pulse-badge" : ""}`}>
              {heroTask.priority === "urgent" ? "Tarea Urgente" : "Tarea Destacada"}
            </span>
            <h1>{heroTask.title}</h1>
            <p>{heroTask.description?.slice(0, 180)}...</p>
            <div className="hero-info">
              <span><MapPin size={18} /> {heroTask.city || "Remoto"}</span>
              <span><Users size={18} /> {heroTask.current_volunteers} / {heroTask.required_volunteers} Voluntarios</span>
              {heroTask.scheduled_date && (
                <span><Calendar size={18} /> {new Date(heroTask.scheduled_date).toLocaleDateString()}</span>
              )}
            </div>
            <div className="hero-cta-row">
              <button onClick={() => handleApply(heroTask.id)} className="btn-primary apply-hero-btn">
                <Briefcase size={20} /> Postularme Ahora
              </button>
              <button onClick={() => openDetail(heroTask)} className="btn-detail-hero">
                <Eye size={18} /> Ver Detalles Completos
              </button>
            </div>
          </div>
        </section>
      )}

      {/* MAIN SECTION */}
      <section className="campaigns-section tasks-section">
        <div className="section-header">
          <div className="section-title-row">
            <h2>
              {agentMode ? (
                <><Sparkles size={22} className="sparkle-icon" /> Tareas Recomendadas para ti</>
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
                placeholder="Buscar por título o descripción..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            <div className="filter-group">
              <Filter size={18} className="filter-icon" />
              <select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)} className="filter-select">
                <option value="all">Todas las prioridades</option>
                <option value="urgent">Urgente</option>
                <option value="high">Alta</option>
                <option value="medium">Media</option>
                <option value="low">Baja</option>
              </select>

              <select value={cityFilter} onChange={(e) => setCityFilter(e.target.value)} className="filter-select">
                <option value="all">Todas las ubicaciones</option>
                {uniqueCities.map(city => (
                  <option key={city} value={city}>{city}</option>
                ))}
              </select>

              <div className="sort-group">
                <SlidersHorizontal size={16} className="filter-icon" />
                <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} className="filter-select">
                  <option value="default">Orden por defecto</option>
                  {agentMode && <option value="score">Mayor compatibilidad</option>}
                  <option value="date">Más recientes</option>
                  <option value="volunteers">Mayor demanda</option>
                </select>
              </div>
            </div>

            {/* AGENT BUTTON */}
            <button
              className={`btn-agent-recommend ${agentMode ? "active" : ""} ${agentLoading ? "loading" : ""}`}
              onClick={agentMode ? loadTasks : handleRecommend}
              disabled={agentLoading}
            >
              {agentLoading ? (
                <><Loader2 size={16} className="spinner-icon" /> Analizando tu perfil...</>
              ) : agentMode ? (
                <><CheckCircle size={16} /> Modo IA Activo</>
              ) : (
                <><Sparkles size={16} /> Recomendar para mí</>
              )}
            </button>
          </div>
        </div>

        {/* LOADING */}
        {isLoading || agentLoading ? (
          <div className="loading-state">
            <Loader2 className="spinner" size={48} />
            <p>{agentLoading ? "🤖 El agente está analizando tu perfil..." : "Cargando tareas disponibles..."}</p>
          </div>
        ) : (
          <>
            {agentMode && (
              <div className="agent-banner">
                <Sparkles size={18} />
                <p>Las tareas están ordenadas por compatibilidad con tu perfil. Las que tienen el badge <strong>⭐ Recomendada</strong> tienen más del 70% de compatibilidad.</p>
              </div>
            )}

            <div className="campaign-grid">
              {remainingTasks.map((t) => {
                const progress = t.required_volunteers
                  ? (t.current_volunteers / t.required_volunteers) * 100
                  : 0;

                return (
                  <div className={`campaign-card glass-card ${agentMode && t.is_recommended ? "agent-recommended-card" : ""}`} key={t.id}>
                    <div className="card-content">
                      <div className="task-header-badge">
                        <span className={`priority-badge priority-${t.priority}`}>
                          {priorityLabel[t.priority] || "Media"}
                        </span>
                        {agentMode && t.agent_score !== undefined && (
                          <span className={`agent-score-badge ${t.is_recommended ? "recommended" : ""}`}>
                            {t.is_recommended && <Star size={12} />}
                            {t.agent_score}%
                          </span>
                        )}
                      </div>

                      <h3>{t.title}</h3>
                      <p className="task-desc">{t.description?.slice(0, 100)}...</p>

                      {agentMode && t.agent_breakdown && (
                        <div className="agent-breakdown-mini">
                          {t.agent_breakdown.map((line, i) => (
                            <span key={i} className="breakdown-line">{line}</span>
                          ))}
                        </div>
                      )}

                      {t.required_skills_data && t.required_skills_data.length > 0 && (
                        <div className="skills-mini-list">
                          <Star size={14} className="star-icon" />
                          {t.required_skills_data.map((skill) => (
                            <span key={skill.id}>{skill.name}</span>
                          ))}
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
                            <span className="progress-label">Progreso</span>
                            <span className="progress-stats"><Users size={12} /> {t.current_volunteers} / {t.required_volunteers}</span>
                          </div>
                          <div className="progress-bar">
                            <div className="progress" style={{ width: `${progress > 100 ? 100 : progress}%` }} />
                          </div>
                        </div>
                      </div>

                      <div className="card-action-row">
                        <button onClick={() => openDetail(t)} className="btn-detail-sm">
                          <Eye size={14} /> Ver más
                        </button>
                        <button onClick={() => handleApply(t.id)} className="btn-secondary apply-btn">
                          <Briefcase size={16} /> Postularme
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {sortedTasks.length === 0 && (
              <div className="no-tasks-found glass-empty-state">
                <AlertCircle size={48} className="empty-icon" />
                <h3>No encontramos tareas</h3>
                <p>Intenta ajustar tus filtros de búsqueda o vuelve más tarde.</p>
                {(searchQuery !== "" || priorityFilter !== "all" || cityFilter !== "all") && (
                  <button className="clear-filters-btn" onClick={() => { setSearchQuery(""); setPriorityFilter("all"); setCityFilter("all"); }}>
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
      </footer>

      {toast && (
        <div className={`toast-notification ${toast.type}`}>
          {toast.type === "success" ? <CheckCircle size={18} className="toast-icon success" /> : <AlertCircle size={18} className="toast-icon error" />}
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
