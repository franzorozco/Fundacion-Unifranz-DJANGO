import { useEffect, useState } from "react";
import React from "react";
import Sidebar from "../../components/Sidebar";
import QRCode from "react-qr-code";
import { API_URL, FRONTEND_URL } from "../../services/api";
import { CheckCircle, AlertCircle, QrCode, ClipboardList, MapPin, Search, Eye, Award, Check, Clock, Sparkles } from "lucide-react";
import ConfirmModal from "../../components/ConfirmModal/ConfirmModal";

export default function CoordinatorDashboard() {
  const [activities, setActivities] = useState([]);
  const [selectedActivity, setSelectedActivity] = useState(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState(null);
  
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [qrType, setQrType] = useState("attendance"); // "attendance" or "completion"
  const [selectedQrToken, setSelectedQrToken] = useState(null);

  const [showMatchmaker, setShowMatchmaker] = useState(false);
  const [suggestedVolunteers, setSuggestedVolunteers] = useState([]);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);

  const fetchSuggestions = async (activityId) => {
    setLoadingSuggestions(true);
    setSuggestedVolunteers([]);
    try {
      const token = localStorage.getItem("token");
      const res = await fetch(`${API_URL}/api/activities/${activityId}/suggest-volunteers/`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if(res.ok) {
        const data = await res.json();
        setSuggestedVolunteers(data);
      } else {
        showToastMessage("Error al obtener sugerencias del agente", "error");
      }
    } catch(e) {
      showToastMessage("Error de conexión con el agente", "error");
    } finally {
      setLoadingSuggestions(false);
    }
  };

  const inviteVolunteer = async (volunteerId) => {
    try {
      const token = localStorage.getItem("token");
      const res = await fetch(`${API_URL}/api/activities/${selectedActivity.id}/invite-volunteer/`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ volunteer_id: volunteerId })
      });
      const data = await res.json();
      if(res.ok) {
        openConfirm({ title: "¡Éxito!", message: "Invitación enviada exitosamente al voluntario.", variant: "success", confirmText: "Entendido", showCancel: false, onConfirm: closeConfirm });
      } else {
        openConfirm({ title: "Error", message: data.error || "Error al invitar al voluntario.", variant: "danger", confirmText: "Entendido", showCancel: false, onConfirm: closeConfirm });
      }
    } catch(e) {
      openConfirm({ title: "Error de conexión", message: "Hubo un problema al intentar invitar. Verifica tu conexión.", variant: "danger", confirmText: "Entendido", showCancel: false, onConfirm: closeConfirm });
    }
  };


  const [confirmState, setConfirmState] = useState({ open: false, onConfirm: null, title: "", message: "", confirmText: "", variant: "danger", icon: undefined });
  const openConfirm = ({ title, message, confirmText, variant, icon, onConfirm, showCancel = true }) => {
    setConfirmState({ open: true, title, message, confirmText, variant, icon, onConfirm, showCancel });
  };
  const closeConfirm = () => setConfirmState(s => ({ ...s, open: false, onConfirm: null }));

  const token = localStorage.getItem("token");

  const showToastMessage = (message, type = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  const loadActivities = async () => {
    try {
      const res = await fetch(`${API_URL}/api/coordinator/activities/`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      setActivities(data);
      if (selectedActivity) {
        const updated = data.find(a => a.id === selectedActivity.id);
        if (updated) setSelectedActivity(updated);
      }
    } catch (e) {
      showToastMessage("Error al cargar actividades", "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadActivities();
  }, []);

  const handleManualAttendance = (volunteerId, action) => {
    openConfirm({
      title: '¿Confirmar acción?',
      message: '¿Seguro que quieres registrar esta acción manualmente?',
      confirmText: 'Sí, confirmar',
      variant: 'info',
      icon: 'check',
      onConfirm: async () => {
        closeConfirm();
        try {
          const res = await fetch(`${API_URL}/api/coordinator/attendance/${volunteerId}/`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`
            },
            body: JSON.stringify({ action })
          });
          const data = await res.json();

          if (res.ok) {
            showToastMessage(data.message, "success");
            loadActivities();
          } else {
            showToastMessage(data.error || "Error al actualizar asistencia", "error");
          }
        } catch (e) {
          showToastMessage("Error de conexión", "error");
        }
      }
    });
  };



  return (
    <div className="layout">
      <Sidebar />
      <div className="users-container" style={{ padding: "30px", width: "100%", background: "#f8fafc", minHeight: "100vh", overflowY: "auto" }}>
        
        <div className="users-header" style={{ marginBottom: "30px" }}>
          <div>
            <h1 style={{ color: "#0f172a", margin: 0, fontSize: "2rem" }}>Panel del Coordinador</h1>
            <p className="subtitle" style={{ color: "#64748b", margin: "8px 0 0 0" }}>Gestiona tus actividades asignadas y controla la asistencia en tiempo real.</p>
          </div>
        </div>

        {loading ? (
          <div style={{ textAlign: "center", padding: "50px" }}><p>Cargando actividades...</p></div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: selectedActivity ? "350px 1fr" : "1fr", gap: "24px", transition: "all 0.3s ease" }}>
            
            {/* COLUMNA IZQUIERDA: LISTA DE ACTIVIDADES */}
            <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
              <h2 style={{ fontSize: "1.2rem", color: "#334155", margin: 0 }}>Mis Actividades Asignadas ({activities.length})</h2>
              
              {activities.length === 0 ? (
                <div style={{ background: "white", padding: "40px 20px", borderRadius: "16px", textAlign: "center", border: "1px dashed #cbd5e1" }}>
                  <ClipboardList size={40} style={{ color: "#94a3b8", margin: "0 auto 10px auto" }} />
                  <p style={{ color: "#64748b", margin: 0 }}>No tienes actividades asignadas actualmente.</p>
                </div>
              ) : (
                activities.map(a => (
                  <div 
                    key={a.id} 
                    onClick={() => setSelectedActivity(a)}
                    style={{ 
                      background: selectedActivity?.id === a.id ? "#eff6ff" : "white", 
                      border: `1px solid ${selectedActivity?.id === a.id ? "#3b82f6" : "#e2e8f0"}`, 
                      borderRadius: "16px", padding: "20px", cursor: "pointer",
                      transition: "all 0.2s ease",
                      boxShadow: selectedActivity?.id === a.id ? "0 4px 12px rgba(59, 130, 246, 0.1)" : "0 2px 4px rgba(0,0,0,0.02)"
                    }}
                  >
                    <h3 style={{ margin: "0 0 8px 0", color: "#1e293b", fontSize: "1.1rem" }}>{a.title}</h3>
                    <p style={{ margin: "0 0 16px 0", color: "#64748b", fontSize: "0.85rem" }}>Campaña: {a.campaign_title || `ID: ${a.campaign}`}</p>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <span className={`status ${a.status === "active" ? "accepted" : "pending"}`}>
                        {a.status === "active" ? "Activa" : a.status}
                      </span>
                      <span style={{ fontSize: "0.85rem", color: "#64748b", display: "flex", alignItems: "center", gap: "4px" }}>
                        <Eye size={14}/> Ver detalles
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* COLUMNA DERECHA: DETALLE DE LA ACTIVIDAD */}
            {selectedActivity && (
              <div style={{ background: "white", borderRadius: "20px", border: "1px solid #e2e8f0", padding: "30px", boxShadow: "0 10px 25px rgba(0,0,0,0.02)" }}>
                
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "24px" }}>
                  <div>
                    <h2 style={{ fontSize: "1.5rem", color: "#0f172a", margin: "0 0 8px 0" }}>{selectedActivity.title}</h2>
                    <p style={{ color: "#64748b", margin: 0 }}>Gestiona la asistencia de los voluntarios registrados para esta actividad.</p>
                  </div>
                  <div style={{ display: "flex", gap: "10px" }}>

                    <button
                      className="primary-btn"
                      style={{ background: "#fef3c7", color: "#92400e", border: "1px solid #fde68a" }}
                      onClick={() => {
                        setShowMatchmaker(true);
                        fetchSuggestions(selectedActivity.id);
                      }}
                    >
                      <Sparkles size={16} /> IA Sugerencias
                    </button>

                    <button
                      className="primary-btn"
                      style={{ background: "#f0fdf4", color: "#166534", border: "1px solid #bbf7d0" }}
                      onClick={() => {
                        setSelectedQrToken(selectedActivity.attendance_token);
                        setQrType("attendance");
                        setQrModalOpen(true);
                      }}
                    >
                      <QrCode size={16} /> QR Llegada
                    </button>
                    <button
                      className="primary-btn"
                      style={{ background: "#eff6ff", color: "#1e40af", border: "1px solid #bfdbfe" }}
                      onClick={() => {
                        setSelectedQrToken(selectedActivity.completion_token);
                        setQrType("completion");
                        setQrModalOpen(true);
                      }}
                    >
                      <CheckCircle size={16} /> QR Salida
                    </button>
                  </div>
                </div>

                {/* LISTA DE VOLUNTARIOS */}
                <h3 style={{ fontSize: "1.1rem", color: "#334155", margin: "0 0 16px 0", borderBottom: "1px solid #e2e8f0", paddingBottom: "10px" }}>Voluntarios Asignados</h3>
                
                <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                  {(!selectedActivity.volunteers || selectedActivity.volunteers.length === 0) ? (
                    <p style={{ color: "#64748b", fontStyle: "italic" }}>No hay voluntarios aprobados para esta actividad aún.</p>
                  ) : (
                    selectedActivity.volunteers.map(vol => (
                      <div key={vol.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "16px", border: "1px solid #f1f5f9", borderRadius: "12px", background: "#f8fafc" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
                          <div style={{ width: "40px", height: "40px", borderRadius: "50%", background: "#e2e8f0", display: "flex", alignItems: "center", justifyContent: "center", color: "#475569", fontWeight: "bold" }}>
                            {vol.user?.username ? vol.user.username.charAt(0).toUpperCase() : "U"}
                          </div>
                          <div>
                            <p style={{ margin: "0 0 4px 0", color: "#1e293b", fontWeight: "600" }}>{vol.user?.username || "Usuario Desconocido"}</p>
                            <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                              {vol.status === "approved" && <span className="status pending">Esperando llegada</span>}
                              {vol.status === "present" && <span className="status accepted" style={{background: "#fef08a", color: "#854d0e"}}>En progreso</span>}
                              {vol.status === "completed" && <span className="status accepted">Completado ({vol.hours_contributed}h)</span>}
                            </div>
                          </div>
                        </div>

                        {/* ACCIONES MANUALES */}
                        <div style={{ display: "flex", gap: "8px" }}>
                          {vol.status === "approved" && (
                            <button 
                              onClick={() => handleManualAttendance(vol.id, "check_in")}
                              style={{ background: "white", border: "1px solid #cbd5e1", padding: "6px 12px", borderRadius: "6px", cursor: "pointer", fontSize: "0.8rem", color: "#334155", display: "flex", alignItems: "center", gap: "4px" }}
                            >
                              <Check size={14}/> Forzar Check-in
                            </button>
                          )}
                          {vol.status === "present" && (
                            <button 
                              onClick={() => handleManualAttendance(vol.id, "check_out")}
                              style={{ background: "white", border: "1px solid #cbd5e1", padding: "6px 12px", borderRadius: "6px", cursor: "pointer", fontSize: "0.8rem", color: "#334155", display: "flex", alignItems: "center", gap: "4px" }}
                            >
                              <CheckCircle size={14} color="#22c55e"/> Forzar Check-out
                            </button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      
      {showMatchmaker && (
        <div className="modal-overlay" onClick={() => setShowMatchmaker(false)}>
          <div className="modal" onClick={e => e.stopPropagation()} style={{ width: '600px', maxWidth: '90vw', maxHeight: '80vh', overflowY: 'auto', borderRadius: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '20px' }}>
              <Sparkles color="#d97706" size={24}/>
              <h2 style={{ margin: 0 }}>Sugerencias del Agente (IA)</h2>
            </div>
            <p style={{ color: 'var(--text-light)', marginBottom: '24px' }}>
              El Agente ha evaluado a los voluntarios disponibles basándose en las habilidades requeridas, ubicación y experiencia para la actividad "{selectedActivity?.title}".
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
      )}

      {/* MODAL QR (REUTILIZADO) */}
      {qrModalOpen && (
        <div className="modal-overlay" onClick={() => setQrModalOpen(false)}>
          <div className="modal" onClick={e => e.stopPropagation()} style={{ width: '400px', textAlign: 'center', borderRadius: '16px' }}>
            <h2 style={{ marginBottom: '10px' }}>
              {qrType === "attendance" ? "Código QR de Llegada" : "Código QR de Salida"}
            </h2>
            <p style={{ color: 'var(--text-light)', marginBottom: '24px' }}>
              {qrType === "attendance" 
                ? "Pide a los voluntarios que escaneen este código al llegar."
                : "Pide a los voluntarios que escaneen este código al finalizar la actividad."}
            </p>
            
            <div style={{ background: 'white', padding: '16px', display: 'inline-block', borderRadius: '12px', border: '1px solid #e2e8f0' }}>
              {selectedQrToken ? (
                 <QRCode value={`${FRONTEND_URL}/${qrType === "attendance" ? "attend" : "complete"}/${selectedQrToken}`} size={250} />
              ) : (
                 <p>Error generando token</p>
              )}
            </div>
            
            <div style={{ marginTop: '30px' }}>
              <button className="primary-btn" style={{ width: '100%', justifyContent: 'center' }} onClick={() => setQrModalOpen(false)}>
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className={`toast-notification ${toast.type}`}>
          {toast.type === "success" ? <CheckCircle size={18} /> : <AlertCircle size={18} />}
          <span>{toast.message}</span>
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
    </div>
  );
}
