import React, { useEffect, useState } from "react";
import Navbar from "../../components/Navbar";
import api from "../../services/api";
import "./MyActivity.css";
import { useNavigate } from "react-router-dom";
import { 
  Heart, 
  Calendar, 
  ShieldCheck, 
  Briefcase, 
  Loader2,
  CheckCircle,
  Clock,
  XCircle,
  AlertCircle
} from "lucide-react";

function MyActivity() {
  const [data, setData] = useState({
    donations: [],
    activities: [],
    volunteer_applications: [],
    task_applications: [],
    verifications: []
  });
  
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("activities");
  const navigate = useNavigate();

  useEffect(() => {
    loadActivity();
  }, []);

  const loadActivity = async () => {
    setLoading(true);
    try {
      const res = await api.get("/my-activity/");
      setData(res.data || { 
        donations: [], 
        activities: [], 
        volunteer_applications: [], 
        task_applications: [],
        verifications: []
      });
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const cancelActivityApplication = async (id) => {
    if(!window.confirm("¿Estás seguro de que deseas cancelar esta postulación?")) return;
    try {
      await api.delete(`/activity-volunteers/${id}/`);
      loadActivity();
    } catch (err) {
      console.error("Error cancelando postulación", err);
    }
  };

  // Render Status Badge with corresponding Icon
  const renderStatusBadge = (status) => {
    let icon = <Clock size={14} />;
    let text = "Pendiente";
    let className = "badge-pending";

    const s = (status || "").toLowerCase();

    if (s === "approved" || s === "accepted" || s === "verified" || s === "completed") {
      icon = <CheckCircle size={14} />;
      text = s === "verified" ? "Verificado" : s === "completed" ? "Completado" : "Aprobado";
      className = "badge-success";
    } else if (s === "rejected" || s === "cancelled") {
      icon = <XCircle size={14} />;
      text = s === "cancelled" ? "Cancelado" : "Rechazado";
      className = "badge-error";
    } else if (s === "under_review" || s === "in_progress") {
      icon = <AlertCircle size={14} />;
      text = "En Progreso";
      className = "badge-warning";
    }

    return (
      <span className={`status-badge ${className}`}>
        {icon} {text}
      </span>
    );
  };

  if (loading) return (
    <div className="activity-page">
      <Navbar />
      <div className="dashboard-loading">
        <Loader2 className="spinner" size={48} />
        <p>Cargando tu información...</p>
      </div>
    </div>
  );

  return (
    <div className="activity-page">
      <Navbar />

      <div className="dashboard-container">
        <div className="dashboard-header">
          <h1>Panel de Control</h1>
          <p>Gestiona todas tus postulaciones, donaciones y estado de voluntariado en un solo lugar.</p>
        </div>

        <div className="dashboard-content">
          {/* SIDEBAR TABS */}
          <aside className="dashboard-sidebar">
            <nav className="dashboard-nav">
              <button 
                className={`nav-item ${activeTab === "activities" ? "active" : ""}`}
                onClick={() => setActiveTab("activities")}
              >
                <Calendar size={20} />
                <span>Actividades de Campañas</span>
                <span className="count-badge">{data.activities?.length || 0}</span>
              </button>
              
              <button 
                className={`nav-item ${activeTab === "tasks" ? "active" : ""}`}
                onClick={() => setActiveTab("tasks")}
              >
                <Briefcase size={20} />
                <span>Tareas Asignadas</span>
                <span className="count-badge">{data.task_applications?.length || 0}</span>
              </button>

              <button 
                className={`nav-item ${activeTab === "volunteering" ? "active" : ""}`}
                onClick={() => setActiveTab("volunteering")}
              >
                <ShieldCheck size={20} />
                <span>Voluntariado General</span>
                <span className="count-badge">{data.volunteer_applications?.length || 0}</span>
              </button>

              <button 
                className={`nav-item ${activeTab === "donations" ? "active" : ""}`}
                onClick={() => setActiveTab("donations")}
              >
                <Heart size={20} />
                <span>Mis Donaciones</span>
                <span className="count-badge">{data.donations?.length || 0}</span>
              </button>
            </nav>
          </aside>

          {/* MAIN CONTENT AREA */}
          <main className="dashboard-main">
            
            {/* TABS CONTENT: ACTIVITIES */}
            {activeTab === "activities" && (
              <div className="tab-pane animate-fade-in">
                <h2>Actividades de Campañas</h2>
                <div className="card-grid">
                  {data.activities.length === 0 ? (
                    <div className="empty-dashboard-state">
                      <Calendar size={48} className="empty-icon" />
                      <h3>Aún no te has postulado a actividades</h3>
                      <button className="btn-primary" onClick={() => navigate("/explore-campaigns")}>Explorar Campañas</button>
                    </div>
                  ) : (
                    data.activities.map((a) => (
                      <div key={a.id} className="dashboard-card">
                        <div className="card-header">
                          <h3>{a.activity}</h3>
                          {renderStatusBadge(a.status)}
                        </div>
                        <div className="card-body">
                          <p><strong>Campaña:</strong> {a.campaign}</p>
                          <p><strong>Postulado el:</strong> {new Date(a.applied_at).toLocaleDateString()}</p>
                        </div>
                        <div className="card-footer">
                          {a.status === "pending" && (
                            <button className="btn-danger-outline" onClick={() => cancelActivityApplication(a.id)}>
                              Cancelar
                            </button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* TABS CONTENT: TASKS */}
            {activeTab === "tasks" && (
              <div className="tab-pane animate-fade-in">
                <h2>Mis Tareas</h2>
                <div className="card-grid">
                  {data.task_applications.length === 0 ? (
                    <div className="empty-dashboard-state">
                      <Briefcase size={48} className="empty-icon" />
                      <h3>No tienes tareas asignadas</h3>
                      <button className="btn-primary" onClick={() => navigate("/explore-tasks")}>Explorar Tareas</button>
                    </div>
                  ) : (
                    data.task_applications.map((t) => (
                      <div key={t.id} className="dashboard-card">
                        <div className="card-header">
                          <h3>{t.task_title}</h3>
                          {renderStatusBadge(t.status)}
                        </div>
                        <div className="card-body">
                          <p><strong>Postulado el:</strong> {new Date(t.applied_at).toLocaleDateString()}</p>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* TABS CONTENT: VOLUNTEERING */}
            {activeTab === "volunteering" && (
              <div className="tab-pane animate-fade-in">
                <h2>Solicitudes de Voluntariado General</h2>
                
                {/* Solicitudes de Voluntariado */}
                <div className="card-grid">
                  {data.volunteer_applications.length === 0 ? (
                    <div className="empty-dashboard-state">
                      <ShieldCheck size={48} className="empty-icon" />
                      <h3>No has enviado solicitud de voluntariado general</h3>
                    </div>
                  ) : (
                    data.volunteer_applications.map((v) => (
                      <div key={v.id} className="dashboard-card highlight-card">
                        <div className="card-header">
                          <h3>Solicitud de Ingreso</h3>
                          {renderStatusBadge(v.status)}
                        </div>
                        <div className="card-body">
                          <p><strong>Disponibilidad:</strong> {v.disponibilidad}</p>
                          <p><strong>Enviado el:</strong> {new Date(v.applied_at).toLocaleDateString()}</p>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {/* Verificaciones */}
                <h3 className="sub-section-title">Estado de Verificación</h3>
                <div className="card-grid">
                  {data.verifications.length === 0 ? (
                    <div className="info-card">
                      <AlertCircle size={24} className="info-icon" />
                      <div>
                        <h4>Aún no hay registros de verificación</h4>
                        <p>La verificación se genera una vez que envías tu solicitud de voluntariado y procedes con el proceso interno.</p>
                      </div>
                    </div>
                  ) : (
                    data.verifications.map((ver) => (
                      <div key={ver.id} className="dashboard-card">
                        <div className="card-header">
                          <h3>Verificación de Identidad</h3>
                          {renderStatusBadge(ver.status)}
                        </div>
                        <div className="card-body">
                          {ver.verified_at && <p><strong>Fecha:</strong> {new Date(ver.verified_at).toLocaleDateString()}</p>}
                          {ver.notes && <p><strong>Notas:</strong> {ver.notes}</p>}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* TABS CONTENT: DONATIONS */}
            {activeTab === "donations" && (
              <div className="tab-pane animate-fade-in">
                <h2>Mis Donaciones</h2>
                <div className="card-grid">
                  {data.donations.length === 0 ? (
                    <div className="empty-dashboard-state">
                      <Heart size={48} className="empty-icon" />
                      <h3>Aún no has realizado donaciones</h3>
                      <button className="btn-primary" onClick={() => navigate("/explore-campaigns")}>Apoyar una Campaña</button>
                    </div>
                  ) : (
                    data.donations.map((d) => (
                      <div key={d.id} className="dashboard-card">
                        <div className="card-header">
                          <h3>{d.campaign}</h3>
                          {renderStatusBadge(d.status)}
                        </div>
                        <div className="card-body">
                          <p><strong>Monto:</strong> {d.money_amount || 0} Bs</p>
                          <p><strong>Fecha:</strong> {new Date(d.created_at).toLocaleDateString()}</p>
                          
                          {d.items && d.items.length > 0 && (
                            <div className="donation-items">
                              <strong>Artículos:</strong>
                              <ul>
                                {d.items.map((i, idx) => (
                                  <li key={idx}>{i.name} (x{i.quantity})</li>
                                ))}
                              </ul>
                            </div>
                          )}
                        </div>
                        <div className="card-footer">
                          <button className="btn-secondary-outline" onClick={() => navigate(`/donations/${d.id}`)}>
                            Ver detalle
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

          </main>
        </div>
      </div>
    </div>
  );
}

export default MyActivity;