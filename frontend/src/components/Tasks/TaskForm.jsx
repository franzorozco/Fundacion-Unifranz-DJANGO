import React, { useState, useEffect } from "react";
import { X, Save, MapPin, Target, Calendar, Sparkles } from "lucide-react";
import "./TaskForm.css"; // We will create a small CSS or use inline styles, but let's stick to the main UI
import CopilotModal from "../agents/CopilotModal";
import toast from "react-hot-toast";

const TaskForm = ({ isOpen, onClose, onSave, task, skillsList = [] }) => {
    const [formData, setFormData] = useState({
        title: "",
        description: "",
        location: "",
        city: "",
        required_volunteers: 1,
        priority: "medium",
        status: "open",
        scheduled_date: "",
        deadline: "",
        deadline: "",
        required_skills: []
    });

    const [isCopilotOpen, setIsCopilotOpen] = useState(false);

    const handleCopilotGenerate = (data) => {
        setFormData(prev => ({
            ...prev,
            title: data.title || prev.title,
            description: data.description || prev.description,
            required_volunteers: data.required_volunteers || prev.required_volunteers,
        }));
        // Si suggested_skills viene en data, intentamos matchearlas por nombre con skillsList
        if (data.suggested_skills && Array.isArray(data.suggested_skills)) {
            const matchedSkills = skillsList
                .filter(s => data.suggested_skills.some(ds => s.name.toLowerCase().includes(ds.toLowerCase()) || ds.toLowerCase().includes(s.name.toLowerCase())))
                .map(s => s.id);
            if (matchedSkills.length > 0) {
                setFormData(prev => ({ ...prev, required_skills: [...new Set([...prev.required_skills, ...matchedSkills])] }));
            }
        }
        toast.success("¡Contenido de la tarea generado por Copilot!");
    };

    useEffect(() => {
        if (task) {
            setFormData({
                title: task.title || "",
                description: task.description || "",
                location: task.location || "",
                city: task.city || "",
                required_volunteers: task.required_volunteers || 1,
                priority: task.priority || "medium",
                status: task.status || "open",
                scheduled_date: task.scheduled_date ? task.scheduled_date.slice(0, 16) : "",
                deadline: task.deadline ? task.deadline.slice(0, 16) : "",
                required_skills: task.required_skills || []
            });
        } else {
            setFormData({
                title: "",
                description: "",
                location: "",
                city: "",
                required_volunteers: 1,
                priority: "medium",
                status: "open",
                scheduled_date: "",
                deadline: "",
                required_skills: []
            });
        }
    }, [task, isOpen]);

    if (!isOpen) return null;

    const handleChange = (e) => {
        const { name, value } = e.target;
        setFormData({ ...formData, [name]: value });
    };

    const handleSkillToggle = (skillId) => {
        setFormData(prev => {
            const hasSkill = prev.required_skills.includes(skillId);
            if (hasSkill) {
                return { ...prev, required_skills: prev.required_skills.filter(id => id !== skillId) };
            } else {
                return { ...prev, required_skills: [...prev.required_skills, skillId] };
            }
        });
    };

    const handleSubmit = (e) => {
        e.preventDefault();
        onSave(formData);
    };

    return (
        <div className="task-modal-overlay">
            <div className="task-modal-content">
                <div className="task-modal-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '15px' }}>
                        <h2 style={{ margin: 0 }}>{task ? "Editar Tarea" : "Nueva Tarea"}</h2>
                        <button 
                            type="button" 
                            onClick={() => setIsCopilotOpen(true)}
                            style={{ background: "linear-gradient(135deg, #4f46e5 0%, #8b5cf6 100%)", color: "white", border: "none", borderRadius: "8px", padding: "6px 12px", display: "flex", alignItems: "center", gap: "6px", cursor: "pointer", fontWeight: "600", fontSize: "0.85rem" }}
                        >
                            <Sparkles size={14} /> Copilot AI
                        </button>
                    </div>
                    <button onClick={onClose} className="tf-close-btn"><X size={24} /></button>
                </div>
                
                <form onSubmit={handleSubmit} className="task-form">
                    <div className="form-group">
                        <label>Título de la Tarea</label>
                        <input 
                            type="text" 
                            name="title" 
                            value={formData.title} 
                            onChange={handleChange} 
                            required 
                            placeholder="Ej: Limpieza del parque central"
                        />
                    </div>

                    <div className="form-group">
                        <label>Descripción</label>
                        <textarea 
                            name="description" 
                            value={formData.description} 
                            onChange={handleChange} 
                            required 
                            placeholder="Detalles sobre la tarea..."
                            rows="4"
                        />
                    </div>

                    <div className="form-row">
                        <div className="form-group half">
                            <label><MapPin size={16} /> Ubicación</label>
                            <input 
                                type="text" 
                                name="location" 
                                value={formData.location} 
                                onChange={handleChange} 
                                placeholder="Dirección específica"
                            />
                        </div>
                        <div className="form-group half">
                            <label>Ciudad</label>
                            <input 
                                type="text" 
                                name="city" 
                                value={formData.city} 
                                onChange={handleChange} 
                                placeholder="Ej: La Paz"
                            />
                        </div>
                    </div>

                    <div className="form-row">
                        <div className="form-group third">
                            <label><Target size={16} /> Voluntarios Req.</label>
                            <input 
                                type="number" 
                                name="required_volunteers" 
                                value={formData.required_volunteers} 
                                onChange={handleChange} 
                                min="1" 
                                required 
                            />
                        </div>
                        <div className="form-group third">
                            <label>Prioridad</label>
                            <select name="priority" value={formData.priority} onChange={handleChange}>
                                <option value="low">Baja</option>
                                <option value="medium">Media</option>
                                <option value="high">Alta</option>
                                <option value="urgent">Urgente</option>
                            </select>
                        </div>
                        <div className="form-group third">
                            <label>Estado</label>
                            <select name="status" value={formData.status} onChange={handleChange}>
                                <option value="open">Abierta</option>
                                <option value="in_progress">En Progreso</option>
                                <option value="full">Llena</option>
                                <option value="completed">Completada</option>
                                <option value="cancelled">Cancelada</option>
                            </select>
                        </div>
                    </div>

                    <div className="form-row">
                        <div className="form-group half">
                            <label><Calendar size={16} /> Fecha Programada</label>
                            <input 
                                type="datetime-local" 
                                name="scheduled_date" 
                                value={formData.scheduled_date} 
                                onChange={handleChange} 
                            />
                        </div>
                        <div className="form-group half">
                            <label>Fecha Límite</label>
                            <input 
                                type="datetime-local" 
                                name="deadline" 
                                value={formData.deadline} 
                                onChange={handleChange} 
                            />
                        </div>
                    </div>

                    <div className="form-group">
                        <label>Habilidades Requeridas</label>
                        <div className="skills-grid" style={{
                            display: 'grid',
                            gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))',
                            gap: '10px',
                            marginTop: '8px'
                        }}>
                            {skillsList.map(skill => (
                                <label key={skill.id} style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '8px',
                                    padding: '8px 12px',
                                    background: formData.required_skills.includes(skill.id) ? 'rgba(20, 184, 166, 0.1)' : '#f8fafc',
                                    border: `1px solid ${formData.required_skills.includes(skill.id) ? 'var(--primary)' : '#e2e8f0'}`,
                                    borderRadius: '8px',
                                    cursor: 'pointer',
                                    fontSize: '0.9rem',
                                    transition: 'all 0.2s',
                                    fontWeight: '500',
                                    color: formData.required_skills.includes(skill.id) ? 'var(--primary)' : '#475569'
                                }}>
                                    <input 
                                        type="checkbox" 
                                        checked={formData.required_skills.includes(skill.id)}
                                        onChange={() => handleSkillToggle(skill.id)}
                                        style={{ display: 'none' }}
                                    />
                                    {skill.name}
                                </label>
                            ))}
                        </div>
                        {skillsList.length === 0 && (
                            <p style={{ color: '#94a3b8', fontSize: '0.85rem' }}>No hay habilidades registradas en el sistema.</p>
                        )}
                    </div>

                    <div className="task-modal-actions">
                        <button type="button" onClick={onClose} className="btn-cancel">Cancelar</button>
                        <button type="submit" className="btn-save">
                            <Save size={18} /> {task ? "Actualizar" : "Guardar"}
                        </button>
                    </div>
                </form>
                <CopilotModal 
                    isOpen={isCopilotOpen} 
                    onClose={() => setIsCopilotOpen(false)} 
                    contextType="task" 
                    onGenerate={handleCopilotGenerate} 
                />
            </div>
        </div>
    );
};

export default TaskForm;
