import React, { useState } from "react";
import QRCode from "react-qr-code";
import { Sparkles, Send, Copy, CheckCircle, AlertTriangle } from "lucide-react";

export function CoordinatorBriefingModal({
  isOpen,
  onClose,
  briefing,
  loading,
  scanning,
  onScan,
  onSelectActivityId,
}) {
  if (!isOpen) return null;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal"
        style={{ maxWidth: "820px", width: "95%", padding: 0, display: "flex", flexDirection: "column", maxHeight: "88vh" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div>
            <h2>Briefing IA de Coordinación en Campo</h2>
            <p style={{ margin: "2px 0 0", fontSize: "0.78rem", color: "#64748b" }}>
              Riesgos de cobertura, check-ins atrasados, cierres pendientes y tasa histórica
            </p>
          </div>
          <button className="cancel-btn" onClick={onClose}>✕</button>
        </div>

        <div style={{ padding: "16px 20px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "12px" }}>
          {loading ? (
            <div style={{ textAlign: "center", padding: "30px", color: "#64748b" }}>
              Analizando actividades en curso...
            </div>
          ) : briefing ? (
            <>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: "10px" }}>
                <div className="coord-kpi-card">
                  <div>
                    <span>Actividades</span>
                    <strong>{briefing.activities_count}</strong>
                  </div>
                </div>
                <div className="coord-kpi-card">
                  <div>
                    <span>Confirmados / Cupos</span>
                    <strong>{briefing.total_confirmed} / {briefing.total_required}</strong>
                  </div>
                </div>
                <div className="coord-kpi-card">
                  <div>
                    <span>En Sitio Ahora</span>
                    <strong>{briefing.total_present}</strong>
                  </div>
                </div>
                <div className="coord-kpi-card">
                  <div>
                    <span>Asistencia Histórica</span>
                    <strong>{briefing.historical_attendance_rate}%</strong>
                  </div>
                </div>
              </div>

              <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "8px", padding: "12px" }}>
                <strong style={{ fontSize: "0.84rem", color: "#0f172a", display: "block", marginBottom: "6px" }}>
                  Recomendaciones Operativas
                </strong>
                <ul style={{ margin: 0, paddingLeft: "18px", fontSize: "0.82rem", color: "#334155", display: "flex", flexDirection: "column", gap: "4px" }}>
                  {briefing.recommendations?.map((r, i) => <li key={i}>{r}</li>)}
                </ul>
              </div>

              {briefing.coverage_gaps?.length > 0 && (
                <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "8px", padding: "12px" }}>
                  <strong style={{ fontSize: "0.84rem", color: "#0f172a", display: "block", marginBottom: "8px" }}>
                    Actividades con Déficit de Voluntarios
                  </strong>
                  <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                    {briefing.coverage_gaps.map((g) => (
                      <div key={g.activity_id} className="coord-vol-row" style={{ background: "#ffffff" }}>
                        <div>
                          <strong style={{ fontSize: "0.84rem", color: "#0f172a" }}>{g.title}</strong>
                          <div style={{ fontSize: "0.76rem", color: "#64748b" }}>
                            {g.campaign} · Confirmados: {g.confirmed}/{g.required}
                          </div>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                          <span className="coord-badge danger">Faltan {g.deficit}</span>
                          <button
                            className="coord-btn"
                            onClick={() => {
                              onSelectActivityId(g.activity_id);
                              onClose();
                            }}
                          >
                            Ir
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {briefing.late_checkins?.length > 0 && (
                <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "8px", padding: "12px" }}>
                  <strong style={{ fontSize: "0.84rem", color: "#0f172a", display: "block", marginBottom: "8px" }}>
                    Check-ins Pendientes en Actividades Iniciadas
                  </strong>
                  <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                    {briefing.late_checkins.map((c) => (
                      <div key={c.activity_id} className="coord-vol-row" style={{ background: "#ffffff" }}>
                        <div>
                          <strong style={{ fontSize: "0.84rem", color: "#0f172a" }}>{c.title}</strong>
                          <div style={{ fontSize: "0.76rem", color: "#64748b" }}>
                            Esperando llegada: {c.volunteers.join(", ")}
                          </div>
                        </div>
                        <span className="coord-badge warn">
                          <AlertTriangle size={12} /> {c.waiting_count} sin llegada
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div style={{ textAlign: "center", padding: "24px", color: "#64748b" }}>
              Sin datos disponibles.
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button className="coord-btn" onClick={onClose}>Cerrar</button>
          <button className="coord-btn primary" onClick={onScan} disabled={scanning}>
            <Sparkles size={14} /> {scanning ? "Escaneando..." : "Generar Alertas Proactivas"}
          </button>
        </div>
      </div>
    </div>
  );
}

export function CoordinatorMatchmakerModal({
  isOpen,
  onClose,
  activityTitle,
  loading,
  suggestions,
  invitedIds,
  onInvite,
}) {
  if (!isOpen) return null;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal"
        style={{ maxWidth: "660px", width: "95%", padding: 0, display: "flex", flexDirection: "column", maxHeight: "85vh" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div>
            <h2>Sugerencias IA para "{activityTitle}"</h2>
            <p style={{ margin: "2px 0 0", fontSize: "0.78rem", color: "#64748b" }}>
              Candidatos evaluados por habilidades, ubicación, distancia y experiencia
            </p>
          </div>
          <button className="cancel-btn" onClick={onClose}>✕</button>
        </div>

        <div style={{ padding: "16px 20px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "10px" }}>
          {loading ? (
            <div style={{ textAlign: "center", padding: "30px", color: "#64748b" }}>
              El agente está analizando perfiles compatibles...
            </div>
          ) : suggestions.length === 0 ? (
            <div style={{ textAlign: "center", padding: "30px", color: "#64748b" }}>
              No se encontraron candidatos disponibles para esta actividad.
            </div>
          ) : (
            suggestions.map((v) => {
              const isInvited = invitedIds.includes(v.id);
              return (
                <div key={v.id} className="coord-vol-row" style={{ alignItems: "flex-start" }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                      <strong style={{ fontSize: "0.9rem", color: "#0f172a" }}>{v.username}</strong>
                      <span className={`coord-badge ${v.is_recommended ? "ok" : ""}`}>
                        {v.agent_score}% Match
                      </span>
                    </div>
                    <div style={{ fontSize: "0.76rem", color: "#64748b", marginTop: "2px" }}>
                      {v.city || "Sin ciudad"} · Nivel Exp: {v.experience_level}
                    </div>
                    {v.agent_reasoning?.[0] && (
                      <div style={{ fontSize: "0.78rem", color: "#334155", marginTop: "6px" }}>
                        {v.agent_reasoning[0]}
                      </div>
                    )}
                  </div>
                  <button
                    className={`coord-btn ${isInvited ? "" : "primary"}`}
                    disabled={isInvited}
                    onClick={() => onInvite(v.id)}
                  >
                    {isInvited ? <><CheckCircle size={14} /> Invitado</> : "Invitar"}
                  </button>
                </div>
              );
            })
          )}
        </div>

        <div className="modal-footer">
          <button className="coord-btn" onClick={onClose}>Cerrar</button>
        </div>
      </div>
    </div>
  );
}

export function CoordinatorBroadcastModal({ isOpen, onClose, activityTitle, onSend, sending }) {
  const [title, setTitle] = useState(`Aviso: ${activityTitle || "Actividad"}`);
  const [message, setMessage] = useState("");

  if (!isOpen) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!message.trim()) return;
    onSend({ title: title.trim(), message: message.trim() });
    setMessage("");
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" style={{ maxWidth: "480px", width: "95%", padding: 0 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Aviso Masivo a Voluntarios</h2>
          <button className="cancel-btn" onClick={onClose}>✕</button>
        </div>
        <form onSubmit={handleSubmit}>
          <div style={{ padding: "16px 20px", display: "flex", flexDirection: "column", gap: "10px" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
              <label style={{ fontSize: "0.74rem", fontWeight: 700, color: "#475569", textTransform: "uppercase" }}>
                Asunto
              </label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                style={{ padding: "8px 10px", borderRadius: "6px", border: "1px solid #cbd5e1", fontSize: "0.84rem" }}
                required
              />
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
              <label style={{ fontSize: "0.74rem", fontWeight: 700, color: "#475569", textTransform: "uppercase" }}>
                Mensaje para todos los inscritos
              </label>
              <textarea
                rows="4"
                placeholder="Ej. Punto de encuentro en puerta principal a las 08:30..."
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                style={{ padding: "8px 10px", borderRadius: "6px", border: "1px solid #cbd5e1", fontSize: "0.84rem", fontFamily: "inherit" }}
                required
              />
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" className="coord-btn" onClick={onClose}>Cancelar</button>
            <button type="submit" className="coord-btn primary" disabled={sending || !message.trim()}>
              <Send size={14} /> {sending ? "Enviando..." : "Enviar Aviso"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function CoordinatorQrModal({ isOpen, onClose, qrType, token, frontendUrl, onCopied }) {
  if (!isOpen) return null;
  const qrUrl = token ? `${frontendUrl}/${qrType === "attendance" ? "attend" : "complete"}/${token}` : "";

  const handleCopy = () => {
    if (!qrUrl) return;
    navigator.clipboard?.writeText(qrUrl);
    onCopied?.();
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" style={{ maxWidth: "400px", width: "95%", padding: 0 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>{qrType === "attendance" ? "QR de Llegada" : "QR de Salida"}</h2>
          <button className="cancel-btn" onClick={onClose}>✕</button>
        </div>
        <div style={{ padding: "20px", textAlign: "center" }}>
          <p style={{ margin: "0 0 14px", fontSize: "0.82rem", color: "#64748b" }}>
            {qrType === "attendance"
              ? "Pide a los voluntarios escanear este código al llegar al punto."
              : "Pide a los voluntarios escanear este código al concluir la jornada."}
          </p>
          <div style={{ background: "#ffffff", padding: "14px", display: "inline-block", borderRadius: "8px", border: "1px solid #e2e8f0" }}>
            {qrUrl ? <QRCode value={qrUrl} size={210} /> : <p>Token no disponible</p>}
          </div>
          {qrUrl && (
            <div style={{ marginTop: "12px" }}>
              <button className="coord-btn" onClick={handleCopy} style={{ margin: "0 auto" }}>
                <Copy size={13} /> Copiar enlace
              </button>
            </div>
          )}
        </div>
        <div className="modal-footer">
          <button className="coord-btn primary" onClick={onClose}>Cerrar</button>
        </div>
      </div>
    </div>
  );
}
