import { useEffect, useState, useRef } from "react";
import { Link } from "react-router-dom";
import { Bell, Info, Calendar, Clipboard, Heart, Megaphone, Check } from "lucide-react";
import api from "../services/api";
import "./NotificationDropdown.css";

export default function NotificationDropdown({ unreadCount, setUnreadCount }) {
  const [isOpen, setIsOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(false);
  const dropdownRef = useRef(null);

  // Fetch notifications
  const fetchNotifications = async () => {
    try {
      setLoading(true);
      const res = await api.get("/notifications/");
      // Get the first 5 notifications
      setNotifications(res.data.results?.slice(0, 5) || res.data.slice(0, 5) || []);
      
      // Update unread count based on response
      const unreads = res.data.results?.filter(n => !n.is_read).length ?? res.data.filter(n => !n.is_read).length ?? 0;
      setUnreadCount(unreads);
    } catch (error) {
      console.error("Error fetching notifications inside dropdown", error);
    } finally {
      setLoading(false);
    }
  };

  // Run on mount
  useEffect(() => {
    fetchNotifications();
    
    // Close dropdown on click outside
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleToggle = () => {
    const nextState = !isOpen;
    setIsOpen(nextState);
    if (nextState) {
      fetchNotifications();
    }
  };

  const handleMarkAsRead = async (e, id, isRead) => {
    e.stopPropagation();
    if (isRead) return;
    try {
      await api.post(`/notifications/${id}/mark-read/`);
      setNotifications(prev =>
        prev.map(n => (n.id === id ? { ...n, is_read: true } : n))
      );
      setUnreadCount(prev => Math.max(0, prev - 1));
    } catch (err) {
      console.error("Error marking notification as read", err);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await api.post("/notifications/mark-all-read/");
      setNotifications(prev => prev.map(n => ({ ...n, is_read: true })));
      setUnreadCount(0);
    } catch (err) {
      console.error("Error marking all read", err);
    }
  };

  const getIcon = (type) => {
    switch (type) {
      case "activity":
        return <Calendar size={18} />;
      case "task":
        return <Clipboard size={18} />;
      case "donation":
        return <Heart size={18} />;
      case "announcement":
        return <Megaphone size={18} />;
      default:
        return <Info size={18} />;
    }
  };

  const formatTime = (dateString) => {
    const d = new Date(dateString);
    const now = new Date();
    const diffMs = now - d;
    const diffMins = Math.floor(diffMs / (1000 * 60));
    const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
    
    if (diffMins < 1) return "Ahora mismo";
    if (diffMins < 60) return `Hace ${diffMins} min`;
    if (diffHours < 24) return `Hace ${diffHours} h`;
    return d.toLocaleDateString();
  };

  return (
    <div className="notification-dropdown-wrapper" ref={dropdownRef}>
      <button 
        className="notification-bell-btn" 
        onClick={handleToggle}
        title="Notificaciones"
      >
        <Bell size={20} />
        {unreadCount > 0 && (
          <span className="notification-badge">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="notification-dropdown-menu">
          <div className="notification-dropdown-header">
            <h3>Notificaciones</h3>
            {unreadCount > 0 && (
              <button className="mark-all-read-btn" onClick={handleMarkAllRead}>
                <Check size={14} /> Marcar todas leídas
              </button>
            )}
          </div>

          <div className="notification-list">
            {loading && notifications.length === 0 ? (
              <div className="notification-empty-state">Cargando...</div>
            ) : notifications.length === 0 ? (
              <div className="notification-empty-state">
                <Bell size={32} opacity={0.3} />
                <p style={{ margin: 0, fontSize: "0.85rem" }}>No tienes notificaciones</p>
              </div>
            ) : (
              notifications.map((n) => (
                <div 
                  key={n.id} 
                  className={`notification-item ${!n.is_read ? "unread" : ""}`}
                  onClick={(e) => handleMarkAsRead(e, n.id, n.is_read)}
                >
                  <div className={`notification-icon-wrapper ${n.notification_type}`}>
                    {getIcon(n.notification_type)}
                  </div>
                  <div className="notification-content">
                    <h4 className="notification-title">{n.title}</h4>
                    <p className="notification-message">{n.message}</p>
                    <span className="notification-time">{formatTime(n.created_at)}</span>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="notification-dropdown-footer">
            <Link 
              to="/notifications" 
              className="notification-view-all"
              onClick={() => setIsOpen(false)}
            >
              Ver todas las notificaciones
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
