import React, { useState, useEffect } from "react";
import { 
    ClipboardList, Plus, Search, Edit3, Trash2, Eye,
    MapPin, Users, Calendar, AlertCircle, CheckCircle, Clock, Star
} from "lucide-react";
import { getTasks, createTask, updateTask, deleteTask } from "../../services/TaskService";
import { getSkills } from "../../services/skillService";
import TaskForm from "./TaskForm";
import TaskVolunteersModal from "./TaskVolunteersModal";
import TaskDetailModal from "./TaskDetailModal";
import ConfirmModal from "../ConfirmModal/ConfirmModal";
import Sidebar from "../Sidebar";
import "./TasksPage.css";

const TasksPage = () => {
    const [tasks, setTasks] = useState([]);
    const [skills, setSkills] = useState([]);
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState("");
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [currentTask, setCurrentTask] = useState(null);
    const [isVolunteerModalOpen, setIsVolunteerModalOpen] = useState(false);
    const [currentVolunteerTask, setCurrentVolunteerTask] = useState(null);
    const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
    const [detailTask, setDetailTask] = useState(null);
    const [confirmState, setConfirmState] = useState({ open: false, onConfirm: null, title: "", message: "" });

    const openConfirm = ({ title, message, confirmText, variant, icon, onConfirm }) => {
        setConfirmState({ open: true, title, message, confirmText, variant, icon, onConfirm });
    };
    const closeConfirm = () => setConfirmState(s => ({ ...s, open: false, onConfirm: null }));

    useEffect(() => {
        loadData();
    }, []);

    const loadData = async () => {
        try {
            setLoading(true);
            const token = localStorage.getItem("token");
            const [tasksData, skillsData] = await Promise.all([
                getTasks(),
                getSkills(token)
            ]);
            setTasks(tasksData);
            setSkills(Array.isArray(skillsData) ? skillsData : skillsData.results || []);
        } catch (error) {
            console.error("Error cargando datos:", error);
        } finally {
            setLoading(false);
        }
    };

    const handleOpenModal = (task = null) => {
        setCurrentTask(task);
        setIsModalOpen(true);
    };

    const handleCloseModal = () => {
        setIsModalOpen(false);
        setCurrentTask(null);
    };

    const handleOpenVolunteerModal = (task) => {
        setCurrentVolunteerTask(task);
        setIsVolunteerModalOpen(true);
    };

    const handleCloseVolunteerModal = () => {
        setIsVolunteerModalOpen(false);
        setCurrentVolunteerTask(null);
    };

    const handleOpenDetailModal = (task) => {
        setDetailTask(task);
        setIsDetailModalOpen(true);
    };

    const handleCloseDetailModal = () => {
        setIsDetailModalOpen(false);
        setDetailTask(null);
    };

    const handleSaveTask = async (taskData) => {
        try {
            if (currentTask) {
                await updateTask(currentTask.id, taskData);
            } else {
                await createTask(taskData);
            }
            handleCloseModal();
            loadData();
        } catch (error) {
            console.error("Error al guardar la tarea:", error);
            openConfirm({
                title: "Error al guardar",
                message: "Ocurrió un error al guardar la tarea.",
                confirmText: "Entendido",
                variant: "danger",
                showCancel: false,
                onConfirm: closeConfirm
            });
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
                    loadData();
                } catch (error) {
                    console.error("Error al eliminar la tarea:", error);
                }
            },
        });
    };

    const getStatusIcon = (status) => {
        switch (status) {
            case 'completed': return <CheckCircle size={16} color="#10b981" />;
            case 'in_progress': return <Clock size={16} color="#3b82f6" />;
            case 'cancelled': return <AlertCircle size={16} color="#ef4444" />;
            case 'full': return <Users size={16} color="#f59e0b" />;
            default: return <AlertCircle size={16} color="#64748b" />;
        }
    };

    const getStatusText = (status) => {
        const statuses = {
            'open': 'Abierta',
            'in_progress': 'En Progreso',
            'completed': 'Completada',
            'cancelled': 'Cancelada',
            'full': 'Llena'
        };
        return statuses[status] || 'Abierta';
    };

    const filteredTasks = tasks.filter(task => 
        task.title.toLowerCase().includes(searchTerm.toLowerCase()) || 
        task.city?.toLowerCase().includes(searchTerm.toLowerCase())
    );

    return (
        <div className="layout">
            <Sidebar />
            <div className="tasks-page-container users-container">
                <div className="users-header">
                    <div className="tasks-header-title">
                        <div className="icon-box">
                            <ClipboardList size={32} />
                        </div>
                        <div>
                            <h1>Gestión de Tareas</h1>
                            <p className="subtitle">Administra las tareas de voluntariado de la fundación</p>
                        </div>
                    </div>
                    <button className="primary-btn" onClick={() => handleOpenModal()}>
                        <Plus size={20} />
                        <span>Nueva Tarea</span>
                    </button>
                </div>

                <div className="toolbar-container" style={{ marginBottom: "24px" }}>
                    <div className="filters-row">
                        <div className="search-box-wrapper" style={{ flex: 1, maxWidth: "400px" }}>
                            <Search size={18} color="#94a3b8" />
                            <input 
                                type="text" 
                                placeholder="Buscar tareas por título o ciudad..." 
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                            />
                        </div>
                    </div>
                    <span className="results-indicator">{filteredTasks.length} resultados</span>
                </div>

            {loading ? (
                <div className="loading-spinner">
                    <div className="spinner"></div>
                    <p>Cargando tareas...</p>
                </div>
            ) : (
                <div className="tasks-grid">
                    {filteredTasks.length > 0 ? (
                        filteredTasks.map(task => (
                            <div key={task.id} className="task-card">
                                <div className="task-card-header">
                                    <div className={`status-badge status-${task.status}`}>
                                        {getStatusIcon(task.status)}
                                        <span>{getStatusText(task.status)}</span>
                                    </div>
                                    <div className="task-actions">
                                        <button onClick={() => handleOpenDetailModal(task)} className="btn-icon view" title="Ver Detalles">
                                            <Eye size={18} />
                                        </button>
                                        <button onClick={() => handleOpenModal(task)} className="btn-icon edit" title="Editar">
                                            <Edit3 size={18} />
                                        </button>
                                        <button onClick={() => handleDeleteTask(task.id)} className="btn-icon delete" title="Eliminar">
                                            <Trash2 size={18} />
                                        </button>
                                    </div>
                                </div>
                                <div className="task-card-body">
                                    <h3>{task.title}</h3>
                                    <p className="task-desc">{task.description}</p>
                                    
                                    <div className="task-meta">
                                        <div className="meta-item">
                                            <MapPin size={16} />
                                            <span>{task.city || "Sin ciudad"}</span>
                                        </div>
                                        <div className="meta-item">
                                            <Users size={16} />
                                            <span>{task.current_volunteers} / {task.required_volunteers} Voluntarios</span>
                                        </div>
                                        {task.scheduled_date && (
                                            <div className="meta-item">
                                                <Calendar size={16} />
                                                <span>{new Date(task.scheduled_date).toLocaleDateString()}</span>
                                            </div>
                                        )}
                                        {task.required_skills_data && task.required_skills_data.length > 0 && (
                                            <div className="meta-item skills-list" style={{ flexWrap: "wrap", gap: "4px" }}>
                                                <Star size={16} />
                                                {task.required_skills_data.map(skill => (
                                                    <span key={skill.id} style={{
                                                        background: "rgba(20, 184, 166, 0.1)",
                                                        color: "var(--primary)",
                                                        padding: "2px 8px",
                                                        borderRadius: "12px",
                                                        fontSize: "0.8rem",
                                                        fontWeight: "600"
                                                    }}>
                                                        {skill.name}
                                                    </span>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                </div>
                                <div className="task-card-footer">
                                    <div className={`priority-indicator priority-${task.priority}`}>
                                        Prioridad: {task.priority === 'low' ? 'Baja' : task.priority === 'medium' ? 'Media' : task.priority === 'high' ? 'Alta' : 'Urgente'}
                                    </div>
                                    <button 
                                        className="btn-volunteers"
                                        onClick={() => handleOpenVolunteerModal(task)}
                                    >
                                        <Users size={16} />
                                        Ver Postulantes ({task.volunteers?.length || 0})
                                    </button>
                                </div>
                            </div>
                        ))
                    ) : (
                        <div className="no-tasks-found">
                            <ClipboardList size={48} color="#cbd5e1" />
                            <h3>No se encontraron tareas</h3>
                            <p>Intenta cambiar tu búsqueda o crea una nueva tarea.</p>
                        </div>
                    )}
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
        </div>
    );
};

export default TasksPage;
