import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Navbar from "../../components/Navbar";
import InteractiveBackground from "../../components/InteractiveBackground";
import { Bell, Info, Calendar, Clipboard, Heart, Megaphone, Check, Trash2, ChevronLeft, ChevronRight } from "lucide-react";
import api from "../../services/api";
import "./NotificationsPage.css";

export default function NotificationsPage() {
  const [notifications, setNotifications] = useState([]);
  const [activeFilter, setActiveFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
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
