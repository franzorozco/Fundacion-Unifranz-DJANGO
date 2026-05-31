import React, { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Play, Check, MapPin, Calendar, ClipboardList } from "lucide-react";
import api from "../../services/api";
import Navbar from "../../components/Navbar";
import ConfirmModal from "../../components/ConfirmModal/ConfirmModal";
import "./MyActiveTasks.css";

const MyActiveTasks = () => {
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [confirmState, setConfirmState] = useState({ open: false, onConfirm: null, title: "", message: "", confirmText: "", variant: "danger", icon: undefined });

  const openConfirm = ({ title, message, confirmText, variant, icon, onConfirm }) => {
    setConfirmState({ open: true, title, message, confirmText, variant, icon, onConfirm });
  };
  const closeConfirm = () => setConfirmState(s => ({ ...s, open: false, onConfirm: null }));

  useEffect(() => {
    fetchActiveTasks();
  }, []);

  const fetchActiveTasks = async () => {
    try {
      setLoading(true);
      const res = await api.get("/tasks/my_active_tasks/");
      setTasks(res.data);
    } catch (err) {
      console.error("Error fetching active tasks:", err);
    } finally {
      setLoading(false);
    }
  };

  const handleStartTask = async (taskId) => {
    try {
      await api.post(`/tasks/${taskId}/start/`);
      fetchActiveTasks();
    } catch (err) {
      console.error("Error starting task:", err);
      openConfirm({
        title: "Error al iniciar",
        message: err.response?.data?.error || "Error al iniciar la tarea",
        confirmText: "Entendido",
        variant: "danger",
        showCancel: false,
        onConfirm: closeConfirm
      });
    }
  };

  const handleCompleteTask = (taskId) => {
    openConfirm({
      title: "¿Finalizar tarea?",
      message: "Marcarás esta tarea como completada. ¿Estás seguro de que has finalizado todas las actividades?",
      confirmText: "Sí, finalizar tarea",
      variant: "success",
      icon: "check",
      onConfirm: async () => {
        closeConfirm();
        try {
          await api.post(`/tasks/${taskId}/complete/`);
          fetchActiveTasks();
        } catch (err) {
          console.error("Error completing task:", err);
          setTimeout(() => {
            openConfirm({
              title: "Error al finalizar",
              message: err.response?.data?.error || "Error al finalizar la tarea",
              confirmText: "Entendido",
              variant: "danger",
              showCancel: false,
              onConfirm: closeConfirm
            });
          }, 100);
        }
      },
    });
  };

  if (loading) {
    return (
      <div className="my-tasks-page">
        <Navbar />
        <div className="loader-container">
          <div className="spinner"></div>
        </div>
      </div>
    );
  }

  return (
    <div className="my-tasks-page">
      <Navbar />

      <main className="my-tasks-main">
        <div className="my-tasks-header">
          <h1>
            <ClipboardList size={32} />
            Mis Tareas Activas
          </h1>
          <p>
            Sigue las instrucciones y marca tus tareas como completadas.
          </p>
        </div>

        {tasks.length === 0 ? (
          <div className="my-tasks-empty">
            <div className="my-tasks-empty-icon">
              <Check size={40} />
            </div>
            <h3>No tienes tareas activas</h3>
            <p>Explora nuevas tareas y postúlate para ayudar.</p>
          </div>
        ) : (
          <div className="my-tasks-grid">
            <AnimatePresence>
              {tasks.map((t) => (
                <motion.div
                  key={t.id}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  className={`my-task-card ${t.volunteer_status === "in_progress" ? "in-progress" : ""}`}
                >
                  <div className="my-task-card-content">
                    <div className="my-task-card-header">
                      <h3>{t.title}</h3>
                      <span className={`my-task-status ${t.volunteer_status === "in_progress" ? "in-progress" : "accepted"}`}>
                        {t.volunteer_status === "in_progress" ? "En Progreso" : "Asignada"}
                      </span>
                    </div>

                    <div className="my-task-details">
                      {t.location && (
                        <div className="my-task-detail-item">
                          <MapPin size={18} />
                          <span>{t.location}, {t.city}</span>
                        </div>
                      )}
                      {t.scheduled_date && (
                        <div className="my-task-detail-item">
                          <Calendar size={18} />
                          <span>{new Date(t.scheduled_date).toLocaleString()}</span>
                        </div>
                      )}
                    </div>

                    {t.volunteer_status === "in_progress" && (
                      <div className="my-task-instructions">
                        <h4>Instrucciones de la tarea:</h4>
                        <p>{t.description}</p>
                      </div>
                    )}

                    <div className="my-task-actions">
                      {t.volunteer_status === "accepted" ? (
                        <button
                          onClick={() => handleStartTask(t.id)}
                          className="btn-start-task"
                        >
                          <Play size={18} /> Iniciar Tarea
                        </button>
                      ) : (
                        <button
                          onClick={() => handleCompleteTask(t.id)}
                          className="btn-finish-task"
                        >
                          <Check size={18} /> Finalizar Tarea
                        </button>
                      )}
                    </div>
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        )}
      </main>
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
};

export default MyActiveTasks;
