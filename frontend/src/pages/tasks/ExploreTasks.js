import React, { useEffect, useState } from "react";
import {
  MapPin,
  Users,
  Calendar,
  Star,
  CheckCircle,
  AlertCircle,
  Briefcase
} from "lucide-react";
import Navbar from "../../components/Navbar";
import InteractiveBackground from "../../components/InteractiveBackground";
import { getTasks, applyTask } from "../../services/TaskService";
import "./ExploreTasks.css";

function ExploreTasks() {
  const [tasks, setTasks] = useState([]);
  const [toast, setToast] = useState(null);

  useEffect(() => {
    loadTasks();
  }, []);

  const showToastMessage = (message, type = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  const loadTasks = async () => {
    try {
      const data = await getTasks();
      const visible = data.filter(
        (t) => t.status === "open" || t.status === "in_progress"
      );

      if (visible.length === 0) {
        setTasks([]);
        return;
      }

      // Colocamos como Hero la de mayor prioridad o la más reciente
      const urgent = visible.find((t) => t.priority === "urgent" || t.priority === "high");
      const hero = urgent || visible[0];
      const others = visible.filter((t) => t.id !== hero.id);

      setTasks([hero, ...others]);
    } catch (error) {
      console.error("Error cargando tareas", error);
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
        loadTasks(); // recargar para ver cambios en cupos si es necesario
      }
    } catch (error) {
      console.error(error);
      if (error.response && error.response.data && error.response.data.error) {
        showToastMessage(error.response.data.error, "error");
      } else {
        showToastMessage("Error al postularte. Inténtalo de nuevo.", "error");
      }
    }
  };

  return (
    <div className="explore">
      <InteractiveBackground />
      <Navbar />

      {/* 🔥 HERO TASK SIEMPRE VISIBLE */}
      {tasks.length > 0 && (
        <section
          className="hero hero-task"
          style={{
            background: "linear-gradient(135deg, rgba(20, 184, 166, 0.9), rgba(236, 72, 153, 0.9))",
          }}
        >
          <div className="hero-content">
            <span className="badge">
              {tasks[0].priority === "urgent" ? "Tarea Urgente" : "Tarea Destacada"}
            </span>

            <h1>{tasks[0].title}</h1>
            <p>{tasks[0].description?.slice(0, 180)}...</p>

            <div className="hero-info">
              <span>
                <MapPin size={16} /> {tasks[0].city || "Remoto"}
              </span>
              <span>
                <Users size={16} /> {tasks[0].current_volunteers} / {tasks[0].required_volunteers} Voluntarios
              </span>
              {tasks[0].scheduled_date && (
                <span>
                  <Calendar size={16} /> {new Date(tasks[0].scheduled_date).toLocaleDateString()}
                </span>
              )}
            </div>

            <button
              onClick={() => handleApply(tasks[0].id)}
              className="btn-primary"
            >
              <Briefcase size={18} />
              Postularme
            </button>
          </div>
        </section>
      )}

      {/* 📦 LISTA DE TAREAS */}
      <section className="campaigns-section tasks-section">
        <h2>Explorar tareas disponibles</h2>

        <div className="campaign-grid">
          {tasks.slice(1).map((t) => {
            const progress = t.required_volunteers
              ? (t.current_volunteers / t.required_volunteers) * 100
              : 0;

            return (
              <div className="campaign-card" key={t.id}>
                <div className="card-content">
                  <div className="task-header-badge">
                    <span className={`priority-badge ${t.priority}`}>
                      {t.priority === "low" ? "Baja" : t.priority === "medium" ? "Media" : t.priority === "high" ? "Alta" : "Urgente"}
                    </span>
                  </div>
                  
                  <h3>{t.title}</h3>
                  <p>{t.description?.slice(0, 100)}...</p>

                  {t.required_skills_data && t.required_skills_data.length > 0 && (
                    <div className="skills-mini-list">
                      <Star size={14} color="#14b8a6" />
                      {t.required_skills_data.map((skill) => (
                        <span key={skill.id}>{skill.name}</span>
                      ))}
                    </div>
                  )}

                  <div className="card-bottom">
                    <div className="meta">
                      <span>
                        <MapPin size={14} /> {t.city || "S/N"}
                      </span>
                      {t.scheduled_date && (
                        <span>
                          <Calendar size={14} /> {new Date(t.scheduled_date).toLocaleDateString()}
                        </span>
                      )}
                    </div>

                    <div className="progress-bar">
                      <div
                        className="progress"
                        style={{ width: `${progress > 100 ? 100 : progress}%` }}
                      />
                    </div>

                    <div className="progress-info">
                      <span>Cupos llenos: {Math.round(progress)}%</span>
                      <span>
                        <Users size={14} style={{display:'inline', verticalAlign:'middle'}}/> {t.current_volunteers} / {t.required_volunteers}
                      </span>
                    </div>
                  </div>

                  <button
                    onClick={() => handleApply(t.id)}
                    className="btn-secondary apply-btn"
                  >
                    <Briefcase size={18} />
                    Postularme
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {tasks.length === 0 && (
          <div className="no-tasks-found" style={{ textAlign: "center", padding: "64px", background: "white", borderRadius: "24px" }}>
            <h3>No hay tareas abiertas en este momento</h3>
            <p>Vuelve pronto para ayudar a la comunidad.</p>
          </div>
        )}
      </section>

      <footer className="footer">
        <h3>Fundación Solidaria</h3>
        <p>Conectando ayuda con quienes más lo necesitan</p>
      </footer>

      {/* Toast Notification */}
      {toast && (
        <div className={`toast-notification ${toast.type}`}>
          {toast.type === "success" ? <CheckCircle size={18} style={{ color: "var(--success)" }} /> : <AlertCircle size={18} style={{ color: "var(--secondary)" }} />}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}

export default ExploreTasks;
