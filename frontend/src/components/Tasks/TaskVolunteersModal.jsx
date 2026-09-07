import React, { useState } from "react";
import { X, Check, CheckCircle, Clock, XCircle, User, Mail, MapPin, Phone, Star, Bot, Award, Sparkles } from "lucide-react";
import { acceptTaskVolunteer, rejectTaskVolunteer } from "../../services/TaskService";
import { API_URL } from "../../services/api";
import ConfirmModal from "../ConfirmModal/ConfirmModal";

const TaskVolunteersModal = ({ isOpen, onClose, task, onUpdate }) => {
    const [confirmState, setConfirmState] = useState({ open: false, onConfirm: null, title: "", message: "" });

    const [showMatchmaker, setShowMatchmaker] = useState(false);
    const [suggestedVolunteers, setSuggestedVolunteers] = useState([]);
    const [loadingSuggestions, setLoadingSuggestions] = useState(false);

    const fetchSuggestions = async () => {
        setLoadingSuggestions(true);
        setSuggestedVolunteers([]);
        try {
            const token = localStorage.getItem("token");
            const res = await fetch(`${API_URL}/api/tasks/${task.id}/suggest_volunteers/`, {
                headers: { Authorization: `Bearer ${token}` }
            });
            if(res.ok) {
                const data = await res.json();
                setSuggestedVolunteers(data);
            }
        } catch(e) {
            console.error(e);
        } finally {
            setLoadingSuggestions(false);
        }
    };

    const inviteVolunteer = async (volunteerId) => {
        try {
            const token = localStorage.getItem("token");
            const res = await fetch(`${API_URL}/api/tasks/${task.id}/invite_volunteer/`, {
                method: "POST",
                headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
                body: JSON.stringify({ volunteer_id: volunteerId })
            });
            if(res.ok) {
                onUpdate();
                openConfirm({ title: "¡Éxito!", message: "Invitación enviada exitosamente.", variant: "success", confirmText: "Entendido", showCancel: false, onConfirm: closeConfirm });
            } else {
                openConfirm({ title: "Error", message: "Error al enviar invitación.", variant: "danger", confirmText: "Entendido", showCancel: false, onConfirm: closeConfirm });
            }
        } catch(e) {
            console.error(e);
            openConfirm({ title: "Error", message: "Error de conexión al enviar invitación.", variant: "danger", confirmText: "Entendido", showCancel: false, onConfirm: closeConfirm });
        }
    };


    const openConfirm = ({ title, message, confirmText, variant, icon, onConfirm, showCancel = true }) => {
        setConfirmState({ open: true, title, message, confirmText, variant, icon, onConfirm, showCancel });
    };
    const closeConfirm = () => setConfirmState(s => ({ ...s, open: false, onConfirm: null }));

    if (!isOpen || !task) return null;

    const handleAccept = async (volunteerId) => {
        try {
            await acceptTaskVolunteer(task.id, volunteerId);
            onUpdate();
        } catch (error) {
            openConfirm({
                title: "Error",
                message: "Error al aceptar al voluntario.",
                confirmText: "Entendido",
                variant: "danger",
                showCancel: false,
                onConfirm: closeConfirm
            });
        }
    };

    const handleReject = (volunteerId) => {
        openConfirm({
            title: "¿Rechazar postulante?",
            message: "El postulante será rechazado y no podrá volver a postularse a esta tarea.",
            confirmText: "Sí, rechazar",
            variant: "warning",
            onConfirm: async () => {
                closeConfirm();
                try {
                    await rejectTaskVolunteer(task.id, volunteerId);
                    onUpdate();
                } catch (error) {
                    setTimeout(() => {
                        openConfirm({
                            title: "Error",
                            message: "Error al rechazar al voluntario.",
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

    let pending = task.volunteers?.filter(v => v.status === "pending") || [];
    const accepted = task.volunteers?.filter(v => v.status === "accepted" || v.status === "completed" || v.status === "in_progress") || [];
    const rejected = task.volunteers?.filter(v => v.status === "rejected" || v.status === "cancelled") || [];

    const invited = task.volunteers?.filter(v => v.status === "invited") || [];


    // Sort pending volunteers by Agent Match Score (highest first)
    pending = pending.sort((a, b) => {
        const scoreA = a.agent_evaluation?.score || 0;
        const scoreB = b.agent_evaluation?.score || 0;
        return scoreB - scoreA;
    });

    const renderVolunteerRow = (v, isPending) => {
        const details = v.volunteer_details || {};
        const agent = v.agent_evaluation || { score: 0, reasoning: "No evaluado", is_recommended: false };
        
        return (
            <div key={v.id} className="volunteer-detailed-card">
                <div className="volunteer-card-header">
                    <div className="volunteer-info">
                        <div className="volunteer-avatar">
                            {details.profile_image ? (
                                <img src={details.profile_image} alt={v.volunteer_username} style={{width:'100%', height:'100%', borderRadius:'50%', objectFit:'cover'}} />
                            ) : (
                                <User size={20} color="#14b8a6" />
                            )}
                        </div>
                        <div>
                            <h4>{v.volunteer_username}</h4>
                            <p className="email-text"><Mail size={12}/> {v.volunteer_email}</p>
                        </div>
                    </div>
                    
                    {!isPending && (
                        <div className={`volunteer-status-badge ${v.status}`}>
                            {v.status === "accepted" && <><CheckCircle size={14}/> Aceptado</>}
                            {v.status === "rejected" && <><XCircle size={14}/> Rechazado</>}
                            {v.status === "completed" && <><CheckCircle size={14}/> Completado</>}
                            {v.status === "cancelled" && <><XCircle size={14}/> Cancelado</>}
                            {v.status === "in_progress" && <><Clock size={14}/> En Progreso</>}
                        </div>
                    )}
                </div>

                <div className="volunteer-card-body">
                    {/* Agent Analysis Section */}
                    {isPending && (
                        <div className={`agent-analysis-box ${agent.is_recommended ? 'agent-recommended' : ''}`}>
                            <div className="agent-analysis-header">
                                <span className="agent-title">
                                    <Bot size={16} /> Análisis de IA
                                </span>
                                <span className="agent-score">
                                    Match: {agent.score}%
                                    {agent.is_recommended && <Award size={16} color="#eab308" style={{marginLeft: "6px"}}/>}
                                </span>
                            </div>
                            <p className="agent-reasoning">{agent.reasoning}</p>
                        </div>
                    )}

                    {details.bio && <p className="volunteer-bio">"{details.bio}"</p>}
                    <div className="volunteer-meta-grid">
                        {details.telefono && (
                            <div className="meta-item-small">
                                <Phone size={14} /> {details.telefono}
                            </div>
                        )}
                        {details.city && (
                            <div className="meta-item-small">
                                <MapPin size={14} /> {details.city}
                            </div>
                        )}
                        {details.experience_level && (
                            <div className="meta-item-small">
                                <Star size={14} /> Nivel exp: {details.experience_level}/5
                            </div>
                        )}
                    </div>
                </div>

                {isPending && (
                    <div className="volunteer-card-actions">
                        <button className="btn-reject-full" onClick={() => handleReject(v.volunteer.id || v.volunteer)}>
                            <X size={16} /> Rechazar
                        </button>
                        <button className="btn-approve-full" onClick={() => handleAccept(v.volunteer.id || v.volunteer)}>
                            <Check size={16} /> Aprobar
                        </button>
                    </div>
                )}
            </div>
        );
    };

    return (
        <>
            <div className="task-modal-overlay">
                <div className="task-modal-content" style={{ maxWidth: "700px" }}>
                    <div className="task-modal-header">
                        <h2>Postulantes: {task.title}</h2>
                        
                        <div style={{ display: 'flex', gap: '10px' }}>
                            <button 
                                className="primary-btn"
                                style={{ background: "#fef3c7", color: "#92400e", border: "1px solid #fde68a" }}
                                onClick={() => {
                                    setShowMatchmaker(true);
                                    fetchSuggestions();
                                }}
                            >
                                <Sparkles size={16} /> IA Sugerencias
                            </button>
                            <button onClick={onClose} className="tf-close-btn"><X size={24} /></button>
                        </div>

                    </div>

                    <div className="volunteers-lists">
                        
                        {invited.length > 0 && (
                            <div className="volunteers-section">
                                <h3><Sparkles size={18} color="#d97706"/> Invitados ({invited.length})</h3>
                                <div className="volunteers-container">
                                    {invited.map(v => renderVolunteerRow(v, false))}
                                </div>
                            </div>
                        )}

                        {pending.length > 0 && (
                            <div className="volunteers-section">
                                <h3><Clock size={18} color="#f59e0b"/> Pendientes de Revisión ({pending.length})</h3>
                                <div className="volunteers-container">
                                    {pending.map(v => renderVolunteerRow(v, true))}
                                </div>
                            </div>
                        )}

                        {accepted.length > 0 && (
                            <div className="volunteers-section">
                                <h3><CheckCircle size={18} color="#10b981"/> Aceptados ({accepted.length})</h3>
                                <div className="volunteers-container">
                                    {accepted.map(v => renderVolunteerRow(v, false))}
                                </div>
                            </div>
                        )}

                        {rejected.length > 0 && (
                            <div className="volunteers-section">
                                <h3><XCircle size={18} color="#ef4444"/> Rechazados ({rejected.length})</h3>
                                <div className="volunteers-container">
                                    {rejected.map(v => renderVolunteerRow(v, false))}
                                </div>
                            </div>
                        )}

                        {(!task.volunteers || task.volunteers.length === 0) && (
                            <div className="no-volunteers">
                                <p>Aún no hay voluntarios postulados para esta tarea.</p>
                            </div>
                        )}
                    </div>
                </div>
            </div>
            
            {showMatchmaker && (
                <div className="task-modal-overlay">
                    <div className="task-modal-content" style={{ maxWidth: '600px', maxHeight: '80vh', overflowY: 'auto' }}>
                        <div className="task-modal-header">
                            <h2><Sparkles color="#d97706" size={24} style={{ marginRight: '8px' }}/> Sugerencias del Agente (IA)</h2>
                        </div>
                        <div style={{ padding: '20px' }}>
                            <p style={{ color: 'var(--text-light)', marginBottom: '24px' }}>
                                El Agente ha evaluado a los voluntarios disponibles basándose en las habilidades requeridas, ubicación y experiencia para esta tarea.
                            </p>
                            
                            {loadingSuggestions ? (
                                <div style={{ textAlign: "center", padding: "40px" }}><p>El agente está analizando perfiles...</p></div>
                            ) : (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                                {suggestedVolunteers.length === 0 ? (
                                    <p>No se encontraron candidatos ideales.</p>
                                ) : (
                                    suggestedVolunteers.map(v => (
                                    <div key={v.id} style={{ border: "1px solid #e2e8f0", borderRadius: "12px", padding: "16px", background: v.is_recommended ? "#f0fdf4" : "#f8fafc" }}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: "12px" }}>
                                        <div>
                                            <h3 style={{ margin: "0 0 4px 0", fontSize: "1.1rem" }}>{v.username}</h3>
                                            <span style={{ fontSize: "0.85rem", color: "#64748b" }}>
                                            {v.city || "Sin ciudad"} • Nivel Exp: {v.experience_level}
                                            </span>
                                        </div>
                                        <div style={{ textAlign: "right" }}>
                                            <div style={{ fontWeight: "bold", color: v.is_recommended ? "#166534" : "#475569" }}>
                                            {v.agent_score}% Match
                                            </div>
                                        </div>
                                        </div>
                                        
                                        <div style={{ background: "white", padding: "10px", borderRadius: "8px", fontSize: "0.9rem", color: "#334155", marginBottom: "12px", fontStyle: "italic", borderLeft: "3px solid #3b82f6" }}>
                                        "{v.agent_reasoning[0]}"
                                        </div>
                                        
                                        <button 
                                            className="primary-btn" 
                                            style={{ width: "100%", justifyContent: "center" }}
                                            onClick={() => inviteVolunteer(v.id)}
                                        >
                                            Enviar Solicitud de Invitación
                                        </button>
                                    </div>
                                    ))
                                )}
                                </div>
                            )}
                            
                            <div style={{ marginTop: '20px' }}>
                                <button className="secondary-btn" style={{ width: '100%', justifyContent: 'center' }} onClick={() => setShowMatchmaker(false)}>
                                    Cerrar
                                </button>
                            </div>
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
                showCancel={confirmState.showCancel}
            />
        </>
    );
};

export default TaskVolunteersModal;
