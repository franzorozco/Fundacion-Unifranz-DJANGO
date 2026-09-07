import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Navbar from "../../components/Navbar";
import InteractiveBackground from "../../components/InteractiveBackground";
import { Bell, Info, Calendar, Clipboard, Heart, Megaphone, Check, Trash2, ChevronLeft, ChevronRight, Sparkles, X } from "lucide-react";
import api from "../../services/api";
import "./NotificationsPage.css";
import ConfirmModal from "../../components/ConfirmModal/ConfirmModal";

export default function NotificationsPage() {
  const [notifications, setNotifications] = useState([]);
  const [activeFilter, setActiveFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);

  const [invitations, setInvitations] = useState({ tasks: [], campaign_activities: [], donations: [] });
  const [loadingInvites, setLoadingInvites] = useState(false);
  const [successModal, setSuccessModal] = useState({ isOpen: false, title: "", message: "", variant: "success", icon: "check" });

  const fetchInvitations = async () => {
    try {
      setLoadingInvites(true);
      const res = await api.get("/users/me/invitations/");
      setInvitations(res.data);
    } catch (e) {
      console.error("Error fetching invitations", e);
    } finally {
      setLoadingInvites(false);
    }
  };

  useEffect(() => {
    fetchInvitations();
  }, []);

  const respondInvitation = async (type, id, action) => {
    try {
      let endpoint = "";
      if (type === "task") endpoint = `/tasks/${id}/respond_invitation/`;
      if (type === "campaign") endpoint = `/activities/${id}/respond-invitation/`;
      if (type === "donation") endpoint = `/tasks/respond-pickup/`;
      
      const body = type === "donation" ? { assignment_id: id, action } : { action };

      await api.post(endpoint, body);
      fetchInvitations();
      
      if (action === "accept") {
        let extraInfo = "";
        if (type === "task") extraInfo = "Recuerda estar presente en el lugar y horario indicado, y seguir las instrucciones del coordinador. ¡Gracias por tu compromiso!";
        if (type === "campaign") extraInfo = "Tu participación es clave para esta campaña. Repasa los detalles en tu calendario y prepárate para hacer la diferencia.";
        if (type === "donation") extraInfo = "Verifica la dirección de recojo con anticipación. Una vez recogidos los ítems, coordina su entrega con la Fundación.";
        
        setSuccessModal({ 
          isOpen: true, 
          title: "¡Solicitud Aceptada!", 
          message: `La invitación ha sido aceptada correctamente. ${extraInfo}`, 
          variant: "success", 
          icon: "check" 
        });
      } else {
        setSuccessModal({ isOpen: true, title: "Invitación Rechazada", message: "Has rechazado la invitación correctamente.", variant: "info", icon: "info" });
      }
    } catch (e) {
      console.error(e);
      setSuccessModal({ isOpen: true, title: "Error", message: "Hubo un problema al procesar tu respuesta.", variant: "danger", icon: "warning" });
    }
  };

  const navigate = useNavigate();

  const FILTERS = [
    { id: "all", label: "Todas", icon: Bell },
    { id: "activity", label: "Actividades", icon: Calendar },
    { id: "task", label: "Tareas", icon: Clipboard },
    { id: "donation", label: "Donaciones", icon: Heart },
    { id: "announcement", label: "Comunicados", icon: Megaphone },
  ];

  // Check auth
  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) {
      navigate("/login");
    }
  }, [navigate]);

  // Fetch count of unread notifications
  const fetchUnreadCount = async () => {
    try {
      const res = await api.get("/notifications/unread-count/");
      setUnreadCount(res.data.count);
    } catch (e) {
      console.error(e);
    }
  };

  // Fetch notifications based on page and filter
  const fetchNotifications = async () => {
    try {
      setLoading(true);
      let url = `/notifications/?page=${page}`;
      if (activeFilter !== "all") {
        url += `&notification_type=${activeFilter}`;
      }
      
      const res = await api.get(url);
      setNotifications(res.data.results || res.data || []);
      setTotalCount(res.data.count || res.data.length || 0);
      
      // DRF pagination calculations
      const limit = 10; // Page size
      setTotalPages(Math.ceil((res.data.count || res.data.length || 0) / limit) || 1);
    } catch (error) {
      console.error("Error fetching notifications list", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchNotifications();
    fetchUnreadCount();
  }, [page, activeFilter]);

  const handleFilterChange = (filterId) => {
    setActiveFilter(filterId);
    setPage(1);
  };

  const handleMarkAsRead = async (id, isRead) => {
    if (isRead) return;
    try {
      await api.post(`/notifications/${id}/mark-read/`);
      setNotifications(prev =>
        prev.map(n => (n.id === id ? { ...n, is_read: true } : n))
      );
      setUnreadCount(prev => Math.max(0, prev - 1));
    } catch (err) {
      console.error(err);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await api.post("/notifications/mark-all-read/");
      setNotifications(prev => prev.map(n => ({ ...n, is_read: true })));
      setUnreadCount(0);
    } catch (err) {
      console.error(err);
    }
  };

  const handleDelete = async (id) => {
    try {
      await api.delete(`/notifications/${id}/`);
      setNotifications(prev => prev.filter(n => n.id !== id));
      setTotalCount(prev => Math.max(0, prev - 1));
      fetchUnreadCount();
    } catch (err) {
      console.error(err);
    }
  };

  const getIcon = (type) => {
    switch (type) {
      case "activity":
        return <Calendar size={22} />;
      case "task":
        return <Clipboard size={22} />;
      case "donation":
        return <Heart size={22} />;
      case "announcement":
        return <Megaphone size={22} />;
      default:
        return <Info size={22} />;
    }
  };

  const formatTime = (dateString) => {
    const d = new Date(dateString);
    return `${d.toLocaleDateString()} a las ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  };

  return (
    <>
      <Navbar />
      <InteractiveBackground />
      <div className="notifications-page-container">
        
        {/* Header Panel */}
        <div className="notifications-header-card">
          <div className="notifications-header-info">
            <h2>Notificaciones</h2>
            <p>
              Tienes {unreadCount} {unreadCount === 1 ? "notificación pendiente" : "notificaciones pendientes"} por leer.
            </p>
          </div>
          {unreadCount > 0 && (
            <div className="notifications-actions">
              <button className="btn-mark-all" onClick={handleMarkAllRead}>
                <Check size={16} /> Marcar todas leídas
              </button>
            </div>
          )}
        </div>

        {/* Tab Filters */}
        <div className="notifications-filters">
          {FILTERS.map((f) => {
            const Icon = f.icon;
            return (
              <button
                key={f.id}
                className={`filter-tab ${activeFilter === f.id ? "active" : ""}`}
                onClick={() => handleFilterChange(f.id)}
              >
                <Icon size={14} />
                {f.label}
              </button>
            );
          })}
        </div>

        
        {/* Invitaciones Pendientes */}
        {(!loadingInvites && (invitations.tasks.length > 0 || invitations.campaign_activities.length > 0 || invitations.donations.length > 0)) && (
          <div className="notifications-list-card" style={{ marginBottom: "20px", border: "2px solid #d97706", background: "#fffbeb" }}>
            <h3 style={{ padding: "20px 20px 0", margin: 0, color: "#92400e", display: "flex", alignItems: "center", gap: "8px" }}>
              <Sparkles size={20} /> Solicitudes de Apoyo Recibidas
            </h3>
            <div className="notifications-items-wrapper" style={{ padding: "20px" }}>
              
              {invitations.tasks.map(t => (
                <div key={`task-${t.id}`} style={{ background: "white", padding: "16px", borderRadius: "12px", border: "1px solid #fde68a", marginBottom: "12px" }}>
                  <h4>Tarea: {t.title}</h4>
                  <p style={{ color: "#64748b", fontSize: "0.9rem", margin: "4px 0 12px" }}>Un coordinador te ha seleccionado como candidato ideal para esta tarea.</p>
                  <div style={{ display: "flex", gap: "10px" }}>
                    <button className="primary-btn" onClick={() => respondInvitation("task", t.id, "accept")}><Check size={16}/> Aceptar</button>
                    <button className="secondary-btn" onClick={() => respondInvitation("task", t.id, "reject")}><X size={16}/> Rechazar</button>
                  </div>
                </div>
              ))}

              {invitations.campaign_activities.map(a => (
                <div key={`camp-${a.id}`} style={{ background: "white", padding: "16px", borderRadius: "12px", border: "1px solid #fde68a", marginBottom: "12px" }}>
                  <h4>Actividad de Campaña: {a.title}</h4>
                  <p style={{ color: "#64748b", fontSize: "0.9rem", margin: "4px 0 12px" }}>Un coordinador te ha seleccionado como candidato ideal para esta actividad.</p>
                  <div style={{ display: "flex", gap: "10px" }}>
                    <button className="primary-btn" onClick={() => respondInvitation("campaign", a.id, "accept")}><Check size={16}/> Aceptar</button>
                    <button className="secondary-btn" onClick={() => respondInvitation("campaign", a.id, "reject")}><X size={16}/> Rechazar</button>
                  </div>
                </div>
              ))}

              {invitations.donations.map(d => (
                <div key={`don-${d.id}`} style={{ background: "white", padding: "16px", borderRadius: "12px", border: "1px solid #fde68a", marginBottom: "12px" }}>
                  <h4>Recojo de Donación: {d.title}</h4>
                  <p style={{ color: "#64748b", fontSize: "0.9rem", margin: "4px 0 12px" }}>El agente de logística te ha asignado como el voluntario óptimo para este recojo.</p>
                  <div style={{ display: "flex", gap: "10px" }}>
                    <button className="primary-btn" onClick={() => respondInvitation("donation", d.id, "accept")}><Check size={16}/> Aceptar</button>
                    <button className="secondary-btn" onClick={() => respondInvitation("donation", d.id, "reject")}><X size={16}/> Rechazar</button>
                  </div>
                </div>
              ))}

            </div>
          </div>
        )}

        <ConfirmModal
          isOpen={successModal.isOpen}
          title={successModal.title}
          message={successModal.message}
          variant={successModal.variant}
          icon={successModal.icon}
          confirmText="Entendido"
          showCancel={false}
          onConfirm={() => setSuccessModal({ ...successModal, isOpen: false })}
        />

        {/* Main List */}
        <div className="notifications-list-card">
          {loading && notifications.length === 0 ? (
            <div className="notifications-extended-empty">Cargando notificaciones...</div>
          ) : notifications.length === 0 ? (
            <div className="notifications-extended-empty">
              <Bell size={48} opacity={0.2} />
              <h3>Historial vacío</h3>
              <p>No tienes notificaciones en esta categoría en este momento.</p>
            </div>
          ) : (
            <div className="notifications-items-wrapper">
              {notifications.map((n) => (
                <div
                  key={n.id}
                  className={`notifications-extended-item ${!n.is_read ? "unread" : ""}`}
                  onClick={() => handleMarkAsRead(n.id, n.is_read)}
                >
                  <div className={`notification-icon-wrapper ${n.notification_type}`}>
                    {getIcon(n.notification_type)}
                  </div>
                  
                  <div className="notification-content">
                    <div style={{ display: "flex", gap: "8px", alignItems: "center", marginBottom: "4px" }}>
                      <h4 className="notification-title">{n.title}</h4>
                      <span className={`notification-type-badge ${n.notification_type}`}>
                        {n.notification_type}
                      </span>
                    </div>
                    <p className="notification-message">{n.message}</p>
                    <span className="notification-time">{formatTime(n.created_at)}</span>
                  </div>

                  <div className="notifications-meta-right">
                    <button 
                      className="btn-item-action" 
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDelete(n.id);
                      }}
                      title="Eliminar"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Pagination Controls */}
          {totalPages > 1 && (
            <div className="notifications-pagination">
              <button
                className="pagination-btn"
                disabled={page === 1 || loading}
                onClick={() => setPage(prev => Math.max(1, prev - 1))}
              >
                <ChevronLeft size={16} style={{ display: 'inline', marginRight: '4px' }} /> Anterior
              </button>
              <span className="pagination-info">
                Página {page} de {totalPages} ({totalCount} elementos)
              </span>
              <button
                className="pagination-btn"
                disabled={page === totalPages || loading}
                onClick={() => setPage(prev => Math.min(totalPages, prev + 1))}
              >
                Siguiente <ChevronRight size={16} style={{ display: 'inline', marginLeft: '4px' }} />
              </button>
            </div>
          )}
        </div>

      </div>
    </>
  );
}
