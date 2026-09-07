import React, { useState, useEffect } from "react";
import { Megaphone, AlertCircle, Plus, Trash2, CheckCircle2, AlertTriangle, Sparkles } from "lucide-react";
import api from "../../services/api";
import "./CampaignAnnouncements.css";
import CopilotModal from "../agents/CopilotModal";

export default function CampaignAnnouncements({ campaignId, canPublishOverride }) {
  const [announcements, setAnnouncements] = useState([]);
  const [loading, setLoading] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [isUrgent, setIsUrgent] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [isCopilotOpen, setIsCopilotOpen] = useState(false);

  const handleCopilotGenerate = (data) => {
    if (data.title) setTitle(data.title);
    if (data.content) setContent(data.content);
  };

  // Determine user permissions
  const token = localStorage.getItem("token");
  let permissions = [];
  let currentUserId = null;
  try {
    permissions = JSON.parse(localStorage.getItem("userPermissions") || "[]");
    if (token) {
      const payload = JSON.parse(atob(token.split(".")[1]));
      currentUserId = payload.user_id;
    }
  } catch (e) {
    permissions = [];
  }

  const hasPublishPermission = 
    permissions.includes("publish_announcements") || 
    permissions.includes("view_admin_dashboard");

  const canPublish = canPublishOverride !== undefined ? canPublishOverride : hasPublishPermission;

  const fetchAnnouncements = async () => {
    try {
      setLoading(true);
      const res = await api.get(`/announcements/?campaign_id=${campaignId}`);
      setAnnouncements(res.data.results || res.data || []);
    } catch (err) {
      console.error("Error fetching campaign announcements", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (campaignId) {
      fetchAnnouncements();
    }
  }, [campaignId]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) {
      setError("Por favor completa el título y el contenido.");
      return;
    }

    try {
      setPublishing(true);
      setError("");
      setSuccess("");

      const payload = {
        campaign: campaignId,
        title,
        content,
        is_urgent: isUrgent
      };

      const res = await api.post("/announcements/", payload);
      setSuccess("Comunicado publicado exitosamente.");
      setTitle("");
      setContent("");
      setIsUrgent(false);
      
      // Prepend the new announcement
      setAnnouncements(prev => [res.data, ...prev]);
      
      setTimeout(() => setSuccess(""), 4000);
    } catch (err) {
      console.error("Error publishing announcement", err);
      setError(err.response?.data?.detail || "No se pudo publicar el comunicado.");
    } finally {
      setPublishing(false);
    }
  };

  const handleDelete = async (announcementId) => {
    if (!window.confirm("¿Estás seguro de que deseas eliminar este comunicado?")) {
      return;
    }
    try {
      await api.delete(`/announcements/${announcementId}/`);
      setAnnouncements(prev => prev.filter(a => a.id !== announcementId));
    } catch (err) {
      console.error("Error deleting announcement", err);
      alert("Error al eliminar el comunicado.");
    }
  };

  const formatTime = (dateString) => {
    const d = new Date(dateString);
    return `${d.toLocaleDateString()} a las ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  };

  return (
    <div className="campaign-announcements-container">
      {/* Creation form (only visible to coordinators and admins) */}
      {canPublish && (
        <div className="announcement-form-card glass-card">
          <div className="card-header-with-icon" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <Megaphone className="icon-megaphone" size={20} />
              <h3 style={{ margin: 0 }}>Publicar Nuevo Comunicado</h3>
            </div>
            <button 
              type="button" 
              onClick={() => setIsCopilotOpen(true)}
              style={{ background: "linear-gradient(135deg, #4f46e5 0%, #8b5cf6 100%)", color: "white", border: "none", borderRadius: "8px", padding: "6px 12px", display: "flex", alignItems: "center", gap: "6px", cursor: "pointer", fontWeight: "600", fontSize: "0.85rem" }}
            >
              <Sparkles size={14} /> Copilot AI
            </button>
          </div>
          
          <form onSubmit={handleSubmit} className="announcement-form">
            {error && <div className="announcement-alert error"><AlertCircle size={16} /> {error}</div>}
            {success && <div className="announcement-alert success"><CheckCircle2 size={16} /> {success}</div>}
            
            <div className="form-group">
              <label>Título del Comunicado</label>
              <input
                type="text"
                placeholder="Ej. Cambio de horario para la entrega de donaciones"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </div>
            
            <div className="form-group">
              <label>Mensaje / Contenido</label>
              <textarea
                placeholder="Escribe el mensaje para los voluntarios de esta campaña aquí..."
                value={content}
                onChange={(e) => setContent(e.target.value)}
                required
                rows={3}
              />
            </div>

            <div className="form-row-actions">
              <label className="checkbox-label-urgent">
                <input
                  type="checkbox"
                  checked={isUrgent}
                  onChange={(e) => setIsUrgent(e.target.checked)}
                />
                <span className="checkbox-custom"></span>
                <span className="label-text urgent-text">
                  <AlertTriangle size={14} style={{ display: 'inline', marginRight: 4 }} />
                  Marcar como urgente
                </span>
              </label>

              <button type="submit" className="btn-publish-announcement" disabled={publishing}>
                {publishing ? "Publicando..." : (
                  <>
                    <Plus size={16} /> Publicar
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Feed list */}
      <div className="announcements-feed">
        <h3 className="feed-title">Comunicados de la Campaña</h3>
        
        {loading && announcements.length === 0 ? (
          <div className="feed-loading">Cargando comunicados...</div>
        ) : announcements.length === 0 ? (
          <div className="feed-empty-state glass-card">
            <Megaphone size={32} opacity={0.3} />
            <p>No hay comunicados publicados en esta campaña aún.</p>
          </div>
        ) : (
          <div className="feed-list">
            {announcements.map((a) => (
              <div key={a.id} className={`announcement-feed-item glass-card ${a.is_urgent ? "urgent" : ""}`}>
                <div className="announcement-item-header">
                  <div className="header-left">
                    <h4 className="announcement-item-title">{a.title}</h4>
                    {a.is_urgent && (
                      <span className="urgent-badge-pill animate-pulse">
                        Urgente
                      </span>
                    )}
                  </div>
                  {canPublish && (
                    <button
                      className="btn-delete-announcement"
                      onClick={() => handleDelete(a.id)}
                      title="Eliminar comunicado"
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>
                
                <p className="announcement-item-content">{a.content}</p>
                
                <div className="announcement-item-meta">
                  <span>Por: <strong>{a.author_name || "Coordinador"}</strong></span>
                  <span className="dot">·</span>
                  <span>{formatTime(a.created_at)}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <CopilotModal 
        isOpen={isCopilotOpen} 
        onClose={() => setIsCopilotOpen(false)} 
        contextType="announcement" 
        onGenerate={handleCopilotGenerate} 
      />
    </div>
  );
}
