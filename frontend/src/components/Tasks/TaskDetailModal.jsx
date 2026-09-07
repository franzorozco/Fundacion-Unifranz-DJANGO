import React from "react";
import {
  X,
  MapPin,
  Users,
  Calendar,
  Star,
  CheckCircle,
  Clock,
  AlertCircle,
  Truck,
  Phone,
  MessageCircle,
  ExternalLink,
  Briefcase,
  ClipboardList,
  Heart,
  Edit3,
  Trash2,
} from "lucide-react";
import { GoogleMap, LoadScript, Marker } from "@react-google-maps/api";
import "./TaskDetailModal.css";

const GOOGLE_MAPS_API_KEY = "AIzaSyD2GCanK5Gxm26zDyPrKc7MNy7WhAJZK7M";

const priorityConfig = {
  urgent: { label: "Urgente", color: "#ef4444", bg: "rgba(239,68,68,0.1)" },
  high:   { label: "Alta",    color: "#f59e0b", bg: "rgba(245,158,11,0.1)" },
  medium: { label: "Media",   color: "#3b82f6", bg: "rgba(59,130,246,0.1)" },
  low:    { label: "Baja",    color: "#10b981", bg: "rgba(16,185,129,0.1)" },
};

const statusConfig = {
  open:        { label: "Abierta",     color: "#10b981", icon: <CheckCircle size={14} /> },
  in_progress: { label: "En Progreso", color: "#3b82f6", icon: <Clock size={14} />       },
  full:        { label: "Llena",       color: "#f59e0b", icon: <Users size={14} />        },
  completed:   { label: "Completada",  color: "#8b5cf6", icon: <CheckCircle size={14} /> },
  cancelled:   { label: "Cancelada",   color: "#ef4444", icon: <AlertCircle size={14} /> },
};

const TaskDetailModal = ({
  task,
  isOpen,
  onClose,
  onEdit,
  onDelete,
  onViewVolunteers,
  isAdminMode = false,
}) => {
  if (!isOpen || !task) return null;

  const priority = priorityConfig[task.priority] || priorityConfig.medium;
  const status   = statusConfig[task.status]     || statusConfig.open;
  const isDonationPickup = task.donation != null;

  const donor = task.donation?.donor || null;
  const donorPhone = donor?.phone || null;
  const donorWhatsapp = donorPhone
    ? `https://wa.me/${donorPhone.replace(/\D/g, "")}`
    : null;
  const donorCall = donorPhone ? `tel:${donorPhone}` : null;
  const donorSMS  = donorPhone ? `sms:${donorPhone}` : null;

  const pickupLat = task.donation?.pickup_lat
    ? parseFloat(task.donation.pickup_lat)
    : null;
  const pickupLng = task.donation?.pickup_lng
    ? parseFloat(task.donation.pickup_lng)
    : null;

  const progress = task.required_volunteers
    ? Math.min((task.current_volunteers / task.required_volunteers) * 100, 100)
    : 0;

  return (
    <div className="tdm-overlay" onClick={onClose}>
      <div className="tdm-modal" onClick={(e) => e.stopPropagation()}>
        {/* ── HEADER ── */}
        <div className="tdm-header" style={{ borderColor: priority.color }}>
          <div className="tdm-header-left">
            <span
              className="tdm-priority-badge"
              style={{ background: priority.bg, color: priority.color }}
            >
              {priority.label}
            </span>
            {isDonationPickup && (
              <span className="tdm-pickup-tag">
                <Truck size={13} /> Recojo de Donación
              </span>
            )}
          </div>

          <div className="tdm-header-right">
            {isAdminMode && (
              <>
                <button className="tdm-icon-btn edit" title="Editar" onClick={() => { onClose(); onEdit(task); }}>
                  <Edit3 size={16} />
                </button>
                <button className="tdm-icon-btn delete" title="Eliminar" onClick={() => { onClose(); onDelete(task.id); }}>
                  <Trash2 size={16} />
                </button>
              </>
            )}
            <button className="tdm-icon-btn close" onClick={onClose}>
              <X size={18} />
            </button>
          </div>
        </div>

        {/* ── SCROLL BODY ── */}
        <div className="tdm-body">
          <h2 className="tdm-title">{task.title}</h2>

          {/* STATUS + PROGRESS */}
          <div className="tdm-status-row">
            <span className="tdm-status-chip" style={{ color: status.color, background: `${status.color}18` }}>
              {status.icon} {status.label}
            </span>
            <div className="tdm-progress-bar">
              <div className="tdm-progress-fill" style={{ width: `${progress}%`, background: priority.color }} />
            </div>
            <span className="tdm-progress-text">
              <Users size={13} /> {task.current_volunteers} / {task.required_volunteers}
            </span>
          </div>

          {/* DESCRIPTION */}
          <div className="tdm-section">
            <h4><ClipboardList size={16} /> Descripción</h4>
            <p className="tdm-description">{task.description || "Sin descripción."}</p>
          </div>

          {/* META INFO GRID */}
          <div className="tdm-meta-grid">
            {task.city && (
              <div className="tdm-meta-item">
                <MapPin size={16} className="tdm-meta-icon" />
                <div>
                  <span className="tdm-meta-label">Ciudad</span>
                  <span className="tdm-meta-value">{task.city}</span>
                </div>
              </div>
            )}
            {task.location && (
              <div className="tdm-meta-item">
                <MapPin size={16} className="tdm-meta-icon" />
                <div>
                  <span className="tdm-meta-label">Lugar / Referencia</span>
                  <span className="tdm-meta-value">{task.location}</span>
                </div>
              </div>
            )}
            {task.scheduled_date && (
              <div className="tdm-meta-item">
                <Calendar size={16} className="tdm-meta-icon" />
                <div>
                  <span className="tdm-meta-label">Fecha Programada</span>
                  <span className="tdm-meta-value">{new Date(task.scheduled_date).toLocaleString("es-ES")}</span>
                </div>
              </div>
            )}
            {task.deadline && (
              <div className="tdm-meta-item">
                <AlertCircle size={16} className="tdm-meta-icon" />
                <div>
                  <span className="tdm-meta-label">Fecha Límite</span>
                  <span className="tdm-meta-value">{new Date(task.deadline).toLocaleString("es-ES")}</span>
                </div>
              </div>
            )}
            {task.campaign && (
              <div className="tdm-meta-item">
                <Heart size={16} className="tdm-meta-icon" />
                <div>
                  <span className="tdm-meta-label">Campaña</span>
                  <span className="tdm-meta-value">{task.campaign?.title || `#${task.campaign}`}</span>
                </div>
              </div>
            )}
          </div>

          {/* SKILLS */}
          {task.required_skills_data && task.required_skills_data.length > 0 && (
            <div className="tdm-section">
              <h4><Star size={16} /> Habilidades Requeridas</h4>
              <div className="tdm-skills-list">
                {task.required_skills_data.map((skill) => (
                  <span key={skill.id} className="tdm-skill-chip">{skill.name}</span>
                ))}
              </div>
            </div>
          )}

          {/* ── PICKUP SECTION ── */}
          {isDonationPickup && (
            <div className="tdm-pickup-section">
              <h4><Truck size={16} /> Información de Recojo de Donación</h4>

              {/* Donor Info */}
              {donor && (
                <div className="tdm-donor-card">
                  <div className="tdm-donor-avatar">
                    {(donor.username?.[0] || "D").toUpperCase()}
                  </div>
                  <div className="tdm-donor-info">
                    <span className="tdm-donor-name">{donor.first_name || donor.username || "Donante"} {donor.last_name || ""}</span>
                    <span className="tdm-donor-email">{donor.email}</span>
                    {donorPhone && <span className="tdm-donor-phone">{donorPhone}</span>}
                  </div>
                </div>
              )}

              {/* Contact Actions */}
              {donor && (
                <div className="tdm-contact-actions">
                  <p className="tdm-contact-label">Contactar al donante:</p>
                  <div className="tdm-contact-btns">
                    {donorWhatsapp && (
                      <a href={donorWhatsapp} target="_blank" rel="noopener noreferrer" className="tdm-contact-btn whatsapp">
                        <MessageCircle size={16} /> WhatsApp
                      </a>
                    )}
                    {donorCall && (
                      <a href={donorCall} className="tdm-contact-btn call">
                        <Phone size={16} /> Llamar
                      </a>
                    )}
                    {donorSMS && (
                      <a href={donorSMS} className="tdm-contact-btn sms">
                        <MessageCircle size={16} /> SMS
                      </a>
                    )}
                    {!donorPhone && (
                      <p style={{ color: "#94a3b8", fontSize: "0.85rem", fontStyle: "italic" }}>
                        El donante no registró un teléfono de contacto. Contáctalo por email: {donor?.email}
                      </p>
                    )}
                  </div>
                </div>
              )}

              {/* Address */}
              {task.location && (
                <div className="tdm-address-box">
                  <MapPin size={15} />
                  <span>{task.location}</span>
                </div>
              )}

              {/* Map */}
              {pickupLat && pickupLng && (
                <div className="tdm-map-container">
                  <LoadScript googleMapsApiKey={GOOGLE_MAPS_API_KEY}>
                    <GoogleMap
                      mapContainerStyle={{ width: "100%", height: "100%" }}
                      center={{ lat: pickupLat, lng: pickupLng }}
                      zoom={15}
                    >
                      <Marker position={{ lat: pickupLat, lng: pickupLng }} />
                    </GoogleMap>
                  </LoadScript>
                </div>
              )}

              {/* Open in Google Maps link */}
              {pickupLat && pickupLng && (
                <a
                  className="tdm-maps-link"
                  href={`https://www.google.com/maps?q=${pickupLat},${pickupLng}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <ExternalLink size={14} /> Abrir ruta en Google Maps
                </a>
              )}
            </div>
          )}
        </div>

        {/* ── FOOTER ── */}
        <div className="tdm-footer">
          {isAdminMode && onViewVolunteers && (
            <button
              className="tdm-footer-btn secondary"
              onClick={() => { onClose(); onViewVolunteers(task); }}
            >
              <Users size={16} /> Ver Postulantes ({task.volunteers?.length || 0})
            </button>
          )}
          <button className="tdm-footer-btn tdm-close-btn" onClick={onClose}>
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
};

export default TaskDetailModal;
