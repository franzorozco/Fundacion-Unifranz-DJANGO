import React, { useState } from "react";
import {
  Sparkles,
  AlertTriangle,
  CheckCircle,
  Send,
  UserCheck,
  Briefcase,
  Calendar,
  MapPin,
} from "lucide-react";

export function RosterHealthModal({
  isOpen,
  onClose,
  data,
  loading,
  scanning,
  onScan,
  onOpenMatchForUserId,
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
            <h2>Agente de Salud del Roster</h2>
            <p style={{ margin: "2px 0 0", fontSize: "0.8rem", color: "#64748b" }}>
              Diagnóstico de carga operativa, brechas de habilidades y capacidad disponible
            </p>
          </div>
          <button className="cancel-btn" onClick={onClose}>✕</button>
        </div>

        <div style={{ padding: "16px 20px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "14px" }}>
          {loading ? (
            <div className="colab-empty">Analizando equipo de colaboradores...</div>
          ) : data ? (
            <>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: "10px" }}>
                <div className="colab-panel-card">
                  <span style={{ fontSize: "0.72rem", color: "#64748b", fontWeight: 700 }}>SALUD DEL ROSTER</span>
                  <strong style={{ fontSize: "1.3rem", color: "#0f172a" }}>{data.health_score}/100</strong>
                  <span style={{ fontSize: "0.78rem", color: "#475569" }}>{data.health_label}</span>
                </div>
                <div className="colab-panel-card">
                  <span style={{ fontSize: "0.72rem", color: "#64748b", fontWeight: 700 }}>DISPONIBLES</span>
                  <strong style={{ fontSize: "1.3rem", color: "#0f172a" }}>
                    {data.available_volunteers} / {data.total_volunteers}
                  </strong>
                  <span style={{ fontSize: "0.78rem", color: "#475569" }}>{data.verified_volunteers} verificados</span>
                </div>
                <div className="colab-panel-card">
                  <span style={{ fontSize: "0.72rem", color: "#64748b", fontWeight: 700 }}>SIN ASIGNACIÓN</span>
                  <strong style={{ fontSize: "1.3rem", color: "#0f172a" }}>{data.idle_available?.length || 0}</strong>
                  <span style={{ fontSize: "0.78rem", color: "#475569" }}>Listos para convocar</span>
                </div>
                <div className="colab-panel-card">
                  <span style={{ fontSize: "0.72rem", color: "#64748b", fontWeight: 700 }}>SOBRECARGA</span>
                  <strong style={{ fontSize: "1.3rem", color: "#b91c1c" }}>{data.overloaded?.length || 0}</strong>
                  <span style={{ fontSize: "0.78rem", color: "#475569" }}>3+ asignaciones</span>
                </div>
              </div>

              {data.recommendations?.length > 0 && (
                <div className="colab-panel-card">
                  <h3>Recomendaciones del Agente</h3>
                  <ul style={{ margin: 0, paddingLeft: "18px", fontSize: "0.84rem", color: "#334155", display: "flex", flexDirection: "column", gap: "4px" }}>
                    {data.recommendations.map((rec, i) => (
                      <li key={i}>{rec}</li>
                    ))}
                  </ul>
                </div>
              )}

              {data.skill_gaps?.length > 0 && (
                <div className="colab-panel-card">
                  <h3>Déficit de Habilidades en Tareas/Actividades Abiertas</h3>
                  <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                    {data.skill_gaps.map((g, i) => (
                      <div key={i} className="colab-history-item">
                        <div>
                          <strong style={{ fontSize: "0.84rem", color: "#0f172a" }}>{g.skill}</strong>
                          <div style={{ fontSize: "0.76rem", color: "#64748b" }}>
                            Cupos requeridos: {g.needed_slots} · Voluntarios disponibles: {g.available_volunteers}
                          </div>
                        </div>
                        <span className="skill-badge" style={{ background: "#fee2e2", color: "#991b1b", borderColor: "#fecaca" }}>
                          Déficit: {g.deficit}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {data.idle_available?.length > 0 && (
                <div className="colab-panel-card">
                  <h3>Voluntarios Disponibles sin Asignación Activa</h3>
                  <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                    {data.idle_available.map((v) => (
                      <div key={v.id} className="colab-history-item">
                        <div>
                          <strong style={{ fontSize: "0.84rem", color: "#0f172a" }}>{v.name}</strong>
                          <div style={{ fontSize: "0.76rem", color: "#64748b" }}>
                            {v.city || "Sin ciudad"} · {v.skills_count} habilidades · {v.total_hours} hrs acumuladas
                          </div>
                        </div>
                        <button
                          className="small-btn ai-small"
                          onClick={() => onOpenMatchForUserId(v.id)}
                        >
                          <Sparkles size={13} /> Buscar Match
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {data.overloaded?.length > 0 && (
                <div className="colab-panel-card">
                  <h3>Colaboradores con Alta Carga</h3>
                  <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                    {data.overloaded.map((o) => (
                      <div key={o.id} className="colab-history-item">
                        <div>
                          <strong style={{ fontSize: "0.84rem", color: "#0f172a" }}>{o.name}</strong>
                          <div style={{ fontSize: "0.76rem", color: "#64748b" }}>
                            {o.tasks} tareas · {o.activities} actividades · Disp: {o.available_hours_per_week}h/sem
                          </div>
                        </div>
                        <span className="skill-badge" style={{ background: "#fef3c7", color: "#92400e", borderColor: "#fde68a" }}>
                          <AlertTriangle size={12} /> {o.active_assignments} activas
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="colab-empty">No se pudo cargar el diagnóstico del roster.</div>
          )}
        </div>

        <div className="modal-footer">
          <button className="colab-btn" onClick={onClose}>Cerrar</button>
          <button className="colab-btn primary" onClick={onScan} disabled={scanning}>
            <Sparkles size={14} /> {scanning ? "Escaneando..." : "Generar Alertas Proactivas"}
          </button>
        </div>
      </div>
    </div>
  );
}

export function CollaboratorMatchModal({
  isOpen,
  onClose,
  matchData,
  loading,
  invitingKey,
  invitedKeys,
  onInvite,
}) {
  if (!isOpen) return null;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal"
        style={{ maxWidth: "740px", width: "95%", padding: 0, display: "flex", flexDirection: "column", maxHeight: "86vh" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div>
            <h2>Match IA: {matchData?.collaborator_name || "Colaborador"}</h2>
            <p style={{ margin: "2px 0 0", fontSize: "0.8rem", color: "#64748b" }}>
              Tareas y actividades compatibles para invitar al colaborador en un clic
            </p>
          </div>
          <button className="cancel-btn" onClick={onClose}>✕</button>
        </div>

        <div style={{ padding: "16px 20px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "10px" }}>
          {loading ? (
            <div className="colab-empty">Calculando compatibilidad con tareas y actividades abiertas...</div>
          ) : matchData?.opportunities?.length > 0 ? (
            matchData.opportunities.map((opp) => {
              const key = `${opp.kind}-${opp.id}`;
              const isInvited = invitedKeys.includes(key);
              const isBusy = invitingKey === key;
              return (
                <div key={key} className="colab-history-item" style={{ alignItems: "flex-start" }}>
                  <div style={{ display: "flex", flexDirection: "column", gap: "4px", flex: 1 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                      <span className="skill-badge" style={{ margin: 0 }}>
                        {opp.kind === "task" ? <Briefcase size={11} /> : <Calendar size={11} />}
                        {opp.kind === "task" ? "Tarea" : "Actividad"}
                      </span>
                      <strong style={{ fontSize: "0.88rem", color: "#0f172a" }}>{opp.title}</strong>
                      <span className="skill-badge" style={{ background: "#eef2ff", color: "#3730a3", borderColor: "#c7d2fe", margin: 0 }}>
                        Match {opp.score}%
                      </span>
                    </div>
                    <div style={{ fontSize: "0.78rem", color: "#64748b", display: "flex", gap: "10px", flexWrap: "wrap" }}>
                      <span>{opp.context}</span>
                      <span><MapPin size={11} style={{ verticalAlign: "middle" }} /> {opp.city}</span>
                      <span>Cupos libres: {opp.slots_left}</span>
                    </div>
                    {opp.reasons?.length > 0 && (
                      <div style={{ fontSize: "0.76rem", color: "#334155" }}>
                        {opp.reasons.join(" · ")}
                      </div>
                    )}
                  </div>
                  <button
                    className={`colab-btn ${isInvited ? "" : "primary"}`}
                    disabled={isInvited || isBusy}
                    onClick={() => onInvite(opp)}
                  >
                    {isInvited ? (
                      <><CheckCircle size={14} /> Invitado</>
                    ) : isBusy ? (
                      "Enviando..."
                    ) : (
                      <><UserCheck size={14} /> Invitar</>
                    )}
                  </button>
                </div>
              );
            })
          ) : (
            <div className="colab-empty">
              No hay tareas ni actividades abiertas disponibles para asignar a este colaborador en este momento.
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button className="colab-btn" onClick={onClose}>Cerrar</button>
        </div>
      </div>
    </div>
  );
}

export function NotifyCollaboratorModal({ user, onClose, onSend, sending }) {
  const [title, setTitle] = useState("Convocatoria de Coordinación");
  const [message, setMessage] = useState("");
  const [notifType, setNotifType] = useState("info");

  if (!user) return null;

  const fullName = `${user.first_name || ""} ${user.last_name || ""}`.trim() || user.username;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!title.trim() || !message.trim()) return;
    onSend(user.id, { title: title.trim(), message: message.trim(), notification_type: notifType });
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" style={{ maxWidth: "480px", width: "95%", padding: 0 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Notificar a {fullName}</h2>
          <button className="cancel-btn" onClick={onClose}>✕</button>
        </div>
        <form onSubmit={handleSubmit}>
          <div style={{ padding: "16px 20px", display: "flex", flexDirection: "column", gap: "10px" }}>
            <div className="colab-field">
              <label>Tipo de aviso</label>
              <select value={notifType} onChange={(e) => setNotifType(e.target.value)}>
                <option value="info">Información general</option>
                <option value="task">Tarea operativa</option>
                <option value="activity">Actividad de campaña</option>
                <option value="announcement">Comunicado</option>
              </select>
            </div>
            <div className="colab-field">
              <label>Asunto</label>
              <input value={title} onChange={(e) => setTitle(e.target.value)} required />
            </div>
            <div className="colab-field">
              <label>Mensaje</label>
              <textarea
                rows="4"
                placeholder="Escribe el mensaje o convocatoria para el colaborador..."
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                required
              />
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" className="colab-btn" onClick={onClose}>Cancelar</button>
            <button type="submit" className="colab-btn primary" disabled={sending || !message.trim()}>
              <Send size={14} /> {sending ? "Enviando..." : "Enviar Notificación"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
