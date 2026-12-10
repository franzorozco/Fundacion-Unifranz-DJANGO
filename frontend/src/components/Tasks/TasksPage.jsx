import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ClipboardList,
  Plus,
  Search,
  Edit3,
  Trash2,
  Eye,
  MapPin,
  Users,
  Calendar,
  CheckCircle,
  Clock,
  Sparkles,
  Download,
  Play,
  Flag,
} from "lucide-react";
import { getTasks, createTask, updateTask, deleteTask } from "../../services/TaskService";
import { getSkills } from "../../services/skillService";
import { getTasksHealth, scanTasksHealth } from "../../services/agentService";
import TaskForm from "./TaskForm";
import TaskVolunteersModal from "./TaskVolunteersModal";
import TaskDetailModal from "./TaskDetailModal";
import TasksHealthModal from "./TasksHealthModal";
import ConfirmModal from "../ConfirmModal/ConfirmModal";
import Sidebar from "../Sidebar";
import "./TasksPage.css";

const STATUS_META = {
  open: { label: "Abierta", cls: "ok" },
  in_progress: { label: "En Progreso", cls: "warn" },
  full: { label: "Llena", cls: "warn" },
  completed: { label: "Completada", cls: "ok" },
  cancelled: { label: "Cancelada", cls: "danger" },
};

const PRIORITY_META = {
  low: { label: "Baja", cls: "" },
  medium: { label: "Media", cls: "" },
  high: { label: "Alta", cls: "warn" },
  urgent: { label: "Urgente", cls: "danger" },
};

const TasksPage = () => {
  const [tasks, setTasks] = useState([]);
  const [skills, setSkills] = useState([]);
  const [loading, setLoading] = useState(true);

  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("");
  const [orderBy, setOrderBy] = useState("id_desc");

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [currentTask, setCurrentTask] = useState(null);
  const [isVolunteerModalOpen, setIsVolunteerModalOpen] = useState(false);
  const [currentVolunteerTaskId, setCurrentVolunteerTaskId] = useState(null);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [detailTaskId, setDetailTaskId] = useState(null);

  const [healthOpen, setHealthOpen] = useState(false);
  const [healthData, setHealthData] = useState(null);
  const [healthLoading, setHealthLoading] = useState(false);
  const [healthScanning, setHealthScanning] = useState(false);

  const [toastMsg, setToastMsg] = useState("");
  const [confirmState, setConfirmState] = useState({
    open: false,
    onConfirm: null,
    title: "",
    message: "",
  });

  const showToast = useCallback((msg) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(""), 3200);
  }, []);

  const openConfirm = ({ title, message, confirmText, variant, icon, onConfirm }) => {
    setConfirmState({ open: true, title, message, confirmText, variant, icon, onConfirm });
  };
  const closeConfirm = () => setConfirmState((s) => ({ ...s, open: false, onConfirm: null }));

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem("token");
      const [tasksData, skillsData] = await Promise.all([getTasks(), getSkills(token)]);
      setTasks(Array.isArray(tasksData) ? tasksData : tasksData?.results || []);
      setSkills(Array.isArray(skillsData) ? skillsData : skillsData?.results || []);
    } catch (error) {
      console.error("Error cargando datos:", error);
      showToast("Error al cargar las tareas");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const currentVolunteerTask = useMemo(
    () => tasks.find((t) => t.id === currentVolunteerTaskId) || null,
    [tasks, currentVolunteerTaskId]
  );

  const detailTask = useMemo(
    () => tasks.find((t) => t.id === detailTaskId) || null,
    [tasks, detailTaskId]
  );

  const handleOpenModal = (task = null) => {
    setCurrentTask(task);
    setIsModalOpen(true);
  };

  const handleCloseModal = () => {
    setIsModalOpen(false);
    setCurrentTask(null);
  };

  const handleOpenVolunteerModal = (task) => {
    setCurrentVolunteerTaskId(task.id);
    setIsVolunteerModalOpen(true);
  };

  const handleCloseVolunteerModal = () => {
    setIsVolunteerModalOpen(false);
    setCurrentVolunteerTaskId(null);
  };

  const handleOpenDetailModal = (task) => {
    setDetailTaskId(task.id);
    setIsDetailModalOpen(true);
  };

  const handleCloseDetailModal = () => {
    setIsDetailModalOpen(false);
    setDetailTaskId(null);
  };

  const handleSaveTask = async (taskData) => {
    try {
      if (currentTask) {
        await updateTask(currentTask.id, taskData);
        showToast("Tarea actualizada correctamente");
      } else {
        await createTask(taskData);
        showToast("Tarea creada correctamente");
      }
      handleCloseModal();
      loadData();
    } catch (error) {
      console.error("Error al guardar la tarea:", error);
      showToast("Ocurrió un error al guardar la tarea");
    }
  };

  const handleQuickStatus = async (task, newStatus) => {
    try {
      await updateTask(task.id, { status: newStatus });
      showToast(`Estado actualizado a ${STATUS_META[newStatus]?.label || newStatus}`);
      loadData();
    } catch (error) {
      console.error(error);
      showToast("No se pudo actualizar el estado");
    }
  };

  const handleDeleteTask = (id) => {
    openConfirm({
      title: "¿Eliminar tarea?",
      message: "Esta acción eliminará la tarea permanentemente y no se puede deshacer.",
      confirmText: "Sí, eliminar",
      variant: "danger",
      icon: "trash",
      onConfirm: async () => {
        closeConfirm();
        try {
          await deleteTask(id);
          showToast("Tarea eliminada");
          loadData();
        } catch (error) {
          console.error("Error al eliminar la tarea:", error);
          showToast("Error al eliminar la tarea");
        }
      },
    });
  };

  const handleOpenHealth = async () => {
    setHealthOpen(true);
    setHealthLoading(true);
    try {
      const data = await getTasksHealth();
      setHealthData(data);
    } catch (error) {
      console.error(error);
      showToast("Error al consultar Agente de Salud de Tareas");
    } finally {
      setHealthLoading(false);
    }
  };

  const handleScanHealth = async () => {
    setHealthScanning(true);
    try {
      const data = await scanTasksHealth();
      if (data?.health) setHealthData(data.health);
      showToast(`Escaneo completado: ${data?.alerts_created || 0} alerta(s) nueva(s)`);
    } catch (error) {
      console.error(error);
      showToast("Error al ejecutar escaneo proactivo");
    } finally {
      setHealthScanning(false);
    }
  };

  const filteredTasks = useMemo(() => {
    let list = [...tasks];
    if (statusFilter !== "all") {
      list = list.filter((t) => t.status === statusFilter);
    }
    if (priorityFilter) {
      list = list.filter((t) => t.priority === priorityFilter);
    }
    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase();
      list = list.filter(
        (t) =>
          (t.title || "").toLowerCase().includes(q) ||
          (t.city || "").toLowerCase().includes(q)
      );
    }
    if (orderBy === "id_desc") {
      list.sort((a, b) => b.id - a.id);
    } else if (orderBy === "priority") {
      const rank = { urgent: 4, high: 3, medium: 2, low: 1 };
      list.sort((a, b) => (rank[b.priority] || 0) - (rank[a.priority] || 0));
    } else if (orderBy === "title_asc") {
      list.sort((a, b) => (a.title || "").localeCompare(b.title || ""));
    }
    return list;
  }, [tasks, statusFilter, priorityFilter, searchTerm, orderBy]);

  const kpis = useMemo(() => {
    const openOrProg = tasks.filter((t) => t.status === "open" || t.status === "in_progress");
    const pendingApps = tasks.reduce(
      (acc, t) => acc + (t.volunteers?.filter((v) => v.status === "pending").length || 0),
      0
    );
    const missingVols = openOrProg.reduce(
      (acc, t) => acc + Math.max(0, (t.required_volunteers || 0) - (t.current_volunteers || 0)),
      0
    );
    return {
      total: tasks.length,
      active: openOrProg.length,
      pendingApps,
      missingVols,
    };
  }, [tasks]);

  const handleExportCSV = () => {
    const headers = ["ID", "Titulo", "Ciudad", "Estado", "Prioridad", "Voluntarios", "Requeridos", "Fecha"];
    const rows = filteredTasks.map((t) => [
      t.id,
      `"${(t.title || "").replace(/"/g, '""')}"`,
      `"${(t.city || "").replace(/"/g, '""')}"`,
      t.status,
      t.priority,
      t.current_volunteers || 0,
      t.required_volunteers || 0,
      t.scheduled_date || "",
    ].join(","));
    const csv = "\uFEFF" + [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `tareas_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="layout">
      <Sidebar />
      <div className="tasks-page-container">
        <div className="tasks-header">
          <div>
            <h1>Gestión de Tareas Operativas</h1>
            <p>Asignación de voluntarios, seguimiento de estado y cobertura inteligente IA</p>
          </div>
          <div className="tasks-header-actions">
            <button className="tasks-btn ai" onClick={handleOpenHealth}>
              <Sparkles size={15} /> Salud y Cobertura IA
            </button>
            <button className="tasks-btn" onClick={handleExportCSV}>
              <Download size={15} /> Exportar CSV
            </button>
            <button className="tasks-btn primary" onClick={() => handleOpenModal()}>
              <Plus size={15} /> Nueva Tarea
            </button>
          </div>
        </div>

        <div className="tasks-kpi-grid">
          <div className="tasks-kpi-card">
            <div>
              <span>Total Tareas</span>
              <strong>{kpis.total}</strong>
            </div>
            <ClipboardList size={18} color="#475569" />
          </div>
          <div className="tasks-kpi-card">
            <div>
              <span>Activas / En Curso</span>
              <strong>{kpis.active}</strong>
            </div>
            <Clock size={18} color="#2563eb" />
          </div>
          <div className="tasks-kpi-card">
            <div>
              <span>Postulantes Pendientes</span>
              <strong>{kpis.pendingApps}</strong>
            </div>
            <Users size={18} color="#d97706" />
          </div>
          <div className="tasks-kpi-card">
            <div>
              <span>Cupos por Cubrir</span>
              <strong>{kpis.missingVols}</strong>
            </div>
            <CheckCircle size={18} color="#16a34a" />
          </div>
        </div>

        <div className="tasks-toolbar">
          <div className="tasks-pills">
            {[
              { id: "all", label: `Todas (${tasks.length})` },
              { id: "open", label: "Abiertas" },
              { id: "in_progress", label: "En Progreso" },
              { id: "full", label: "Llenas" },
              { id: "completed", label: "Completadas" },
              { id: "cancelled", label: "Canceladas" },
            ].map((p) => (
              <button
                key={p.id}
                className={`tasks-pill ${statusFilter === p.id ? "active" : ""}`}
                onClick={() => setStatusFilter(p.id)}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="tasks-filters-row">
            <div className="tasks-search-wrap">
              <Search size={15} />
              <input
                type="text"
                placeholder="Buscar por título o ciudad..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>

            <select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)}>
              <option value="">Todas las prioridades</option>
              <option value="urgent">Urgente</option>
              <option value="high">Alta</option>
              <option value="medium">Media</option>
              <option value="low">Baja</option>
            </select>

            <select value={orderBy} onChange={(e) => setOrderBy(e.target.value)}>
              <option value="id_desc">Más recientes</option>
              <option value="priority">Mayor prioridad</option>
              <option value="title_asc">Título A-Z</option>
            </select>
          </div>
        </div>

        {loading ? (
          <div style={{ textAlign: "center", padding: "36px", color: "#64748b" }}>
            Cargando tareas...
          </div>
        ) : filteredTasks.length > 0 ? (
          <div className="tasks-grid">
            {filteredTasks.map((task) => {
              const st = STATUS_META[task.status] || STATUS_META.open;
              const pr = PRIORITY_META[task.priority] || PRIORITY_META.medium;
              const pendingCount = task.volunteers?.filter((v) => v.status === "pending").length || 0;

              return (
                <div key={task.id} className="task-card">
                  <div>
                    <div className="task-card-header">
                      <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                        <span className={`task-chip ${st.cls}`}>{st.label}</span>
                        <span className={`task-chip ${pr.cls}`}>{pr.label}</span>
                      </div>
                      <div className="task-actions">
                        <button onClick={() => handleOpenDetailModal(task)} className="btn-icon" title="Ver Detalles">
                          <Eye size={14} />
                        </button>
                        <button onClick={() => handleOpenModal(task)} className="btn-icon" title="Editar">
                          <Edit3 size={14} />
                        </button>
                        <button onClick={() => handleDeleteTask(task.id)} className="btn-icon delete" title="Eliminar">
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>

                    <div className="task-card-body" style={{ marginTop: "10px" }}>
                      <h3>{task.title}</h3>
                      <p className="task-desc">{task.description}</p>

                      <div className="task-meta">
                        <div className="meta-item">
                          <MapPin size={13} />
                          <span>{task.city || "Sin ciudad"}</span>
                        </div>
                        <div className="meta-item">
                          <Users size={13} />
                          <span>
                            {task.current_volunteers} / {task.required_volunteers} Voluntarios
                          </span>
                        </div>
                        {task.scheduled_date && (
                          <div className="meta-item">
                            <Calendar size={13} />
                            <span>{new Date(task.scheduled_date).toLocaleDateString()}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="task-card-footer">
                    <div className="task-quick-actions">
                      {task.status === "open" && (
                        <button className="tasks-btn" onClick={() => handleQuickStatus(task, "in_progress")}>
                          <Play size={12} /> Iniciar
                        </button>
                      )}
                      {task.status === "in_progress" && (
                        <button className="tasks-btn" onClick={() => handleQuickStatus(task, "completed")}>
                          <Flag size={12} /> Completar
                        </button>
                      )}
                    </div>
                    <button className="tasks-btn primary" onClick={() => handleOpenVolunteerModal(task)}>
                      <Users size={13} />
                      Postulantes ({task.volunteers?.length || 0})
                      {pendingCount > 0 ? ` · ${pendingCount} pend.` : ""}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: "10px", padding: "32px", textAlign: "center", color: "#64748b" }}>
            No se encontraron tareas con los filtros seleccionados.
          </div>
        )}

        <TaskForm
          isOpen={isModalOpen}
          onClose={handleCloseModal}
          onSave={handleSaveTask}
          task={currentTask}
          skillsList={skills}
        />

        <TaskVolunteersModal
          isOpen={isVolunteerModalOpen}
          onClose={handleCloseVolunteerModal}
          task={currentVolunteerTask}
          onUpdate={loadData}
        />

        <TaskDetailModal
          isOpen={isDetailModalOpen}
          onClose={handleCloseDetailModal}
          task={detailTask}
          isAdminMode={true}
          onEdit={handleOpenModal}
          onDelete={handleDeleteTask}
          onViewVolunteers={handleOpenVolunteerModal}
        />

        <TasksHealthModal
          isOpen={healthOpen}
          onClose={() => setHealthOpen(false)}
          data={healthData}
          loading={healthLoading}
          scanning={healthScanning}
          onScan={handleScanHealth}
          onOpenTaskVolunteers={(taskId) => {
            setCurrentVolunteerTaskId(taskId);
            setIsVolunteerModalOpen(true);
          }}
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

        {toastMsg && <div className="tasks-toast">{toastMsg}</div>}
      </div>
    </div>
  );
};

export default TasksPage;
