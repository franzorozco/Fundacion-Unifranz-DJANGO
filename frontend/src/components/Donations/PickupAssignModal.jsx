import React, { useState } from "react";
import {
  X, Truck, User, Phone, MessageCircle, Star,
  CheckCircle, MapPin, Loader2, Sparkles, AlertCircle
} from "lucide-react";
import { GoogleMap, LoadScript, Marker } from "@react-google-maps/api";
import { getPickupAssignments } from "../../services/TaskService";
import "./PickupAssignModal.css";

const GOOGLE_MAPS_API_KEY = "AIzaSyD2GCanK5Gxm26zDyPrKc7MNy7WhAJZK7M";

function PickupAssignModal({ donation, isOpen, onClose }) {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  const runAgent = async () => {
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const data = await getPickupAssignments(donation.id);
      setResult(data);
    } catch (err) {
      setError("Error al ejecutar el agente. Verifica que tengas permisos de administrador.");
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen || !donation) return null;

  const lat = donation.pickup_lat ? parseFloat(donation.pickup_lat) : null;
  const lng = donation.pickup_lng ? parseFloat(donation.pickup_lng) : null;

  return (
    <div className="pam-overlay" onClick={onClose}>
      <div className="pam-modal" onClick={(e) => e.stopPropagation()}>

        {/* HEADER */}
        <div className="pam-header">
          <div className="pam-header-left">
            <Truck size={22} />
            <div>
              <h2>Asignación de Recojo</h2>
              <p>Donación #{donation.id} · {donation.pickup_address || "Sin dirección registrada"}</p>
            </div>
          </div>
          <button className="pam-close" onClick={onClose}><X size={20} /></button>
        </div>

        {/* MAP */}
        {lat && lng && (
          <div className="pam-map">
            <LoadScript googleMapsApiKey={GOOGLE_MAPS_API_KEY}>
              <GoogleMap
                mapContainerStyle={{ width: "100%", height: "100%" }}
                center={{ lat, lng }}
                zoom={14}
              >
                <Marker position={{ lat, lng }} />
              </GoogleMap>
            </LoadScript>
          </div>
        )}

        {/* RUN AGENT BUTTON */}
        {!result && !loading && (
          <div className="pam-cta">
            <Sparkles size={32} className="pam-cta-icon" />
            <h3>Agente de Asignación de Recojo</h3>
            <p>El agente analizará a todos los voluntarios activos y los rankeará según su proximidad geográfica, experiencia y tareas completadas.</p>
            <button className="pam-run-btn" onClick={runAgent}>
              <Sparkles size={16} /> Ejecutar Agente
            </button>
          </div>
        )}

        {/* LOADING */}
        {loading && (
          <div className="pam-loading">
            <Loader2 size={36} className="pam-spinner" />
            <p>El agente está analizando voluntarios disponibles...</p>
          </div>
        )}

        {/* ERROR */}
        {error && (
          <div className="pam-error">
            <AlertCircle size={20} />
            <span>{error}</span>
          </div>
        )}

        {/* RESULTS */}
        {result && (
          <div className="pam-results">
            <div className="pam-results-header">
              <Sparkles size={16} />
              <span>{result.candidates.length} voluntario(s) evaluados · ordenados por compatibilidad</span>
              <button className="pam-rerun" onClick={runAgent}>↺ Volver a evaluar</button>
            </div>

            {result.candidates.length === 0 ? (
              <div className="pam-empty">
                <User size={36} />
                <p>No hay voluntarios disponibles con perfil registrado.</p>
              </div>
            ) : (
              result.candidates.map((c, i) => (
                <div key={c.id} className={`pam-candidate ${c.is_recommended ? "pam-top" : ""}`}>
                  <div className="pam-rank">#{i + 1}</div>
                  <div className="pam-candidate-avatar">
                    {(c.username?.[0] || "V").toUpperCase()}
                  </div>
                  <div className="pam-candidate-info">
                    <div className="pam-candidate-top">
                      <span className="pam-name">{c.username}</span>
                      {c.is_recommended && (
                        <span className="pam-recommended-badge">
                          <Star size={12} /> Recomendado
                        </span>
                      )}
                      <span className={`pam-score ${c.agent_score >= 70 ? "high" : c.agent_score >= 40 ? "mid" : "low"}`}>
                        {c.agent_score}%
                      </span>
                    </div>

                    <div className="pam-meta">
                      {c.city && <span><MapPin size={12} /> {c.city}</span>}
                      <span><CheckCircle size={12} /> {c.completed_tasks} tareas completadas</span>
                      <span><Star size={12} /> Nivel {c.experience_level}/5</span>
                    </div>

                    <div className="pam-reasoning">
                      {c.agent_reasoning.map((r, idx) => (
                        <span key={idx} className="pam-reason-line">{r}</span>
                      ))}
                    </div>

                    <div className="pam-contact-btns">
                      {c.telefono && (
                        <>
                          <a href={`https://wa.me/${c.telefono.replace(/\D/g,"")}`} target="_blank" rel="noopener noreferrer" className="pam-contact whatsapp">
                            <MessageCircle size={14} /> WhatsApp
                          </a>
                          <a href={`tel:${c.telefono}`} className="pam-contact call">
                            <Phone size={14} /> Llamar
                          </a>
                        </>
                      )}
                      <span className="pam-email">{c.email}</span>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default PickupAssignModal;
