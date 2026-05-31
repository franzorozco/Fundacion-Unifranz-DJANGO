import React, { useState } from "react";
import { X, Check, CheckCircle, Clock, XCircle, User, Mail, MapPin, Phone, Star, Bot, Award } from "lucide-react";
import { acceptTaskVolunteer, rejectTaskVolunteer } from "../../services/TaskService";
import ConfirmModal from "../ConfirmModal/ConfirmModal";

const TaskVolunteersModal = ({ isOpen, onClose, task, onUpdate }) => {
    const [confirmState, setConfirmState] = useState({ open: false, onConfirm: null, title: "", message: "" });

    const openConfirm = ({ title, message, confirmText, variant, icon, onConfirm }) => {
        setConfirmState({ open: true, title, message, confirmText, variant, icon, onConfirm });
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
                        <button onClick={onClose} className="close-btn"><X size={24} /></button>
                    </div>

                    <div className="volunteers-lists">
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
        </>
    );
};

export default TaskVolunteersModal;
