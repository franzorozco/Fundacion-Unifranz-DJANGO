import React from "react";
import { Sparkles, AlertTriangle, Users, Clock } from "lucide-react";

export default function TasksHealthModal({
  isOpen,
  onClose,
  data,
  loading,
  scanning,
  onScan,
  onOpenTaskVolunteers,
}) {
  if (!isOpen) return null;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal"
        style={{ maxWidth: "800px", width: "95%", padding: 0, display: "flex", flexDirection: "column", maxHeight: "88vh" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div>
            <h2>Agente de Salud y Cobertura de Tareas</h2>
            <p style={{ margin: "2px 0 0", fontSize: "0.78rem", color: "#64748b" }}>
              Diagnóstico de déficit de voluntarios, plazos vencidos, postulantes pendientes y habilidades
            </p>
          </div>
          <button className="cancel-btn" onClick={onClose}>✕</button>
        </div>

        <div style={{ padding: "16px 20px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "12px" }}>
          {loading ? (
            <div style={{ textAlign: "center", padding: "30px", color: "#64748b" }}>
              Analizando cartera de tareas operativas...
            </div>
          ) : data ? (
            <>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: "10px" }}>
                <div className="tasks-kpi-card">
                  <div>
                    <span>Salud Operativa</span>
                    <strong>{data.health_score}/100</strong>
                  </div>
                </div>
                <div className="tasks-kpi-card">
                  <div>
                    <span>Cobertura Cupos</span>
                    <strong>{data.coverage_pct}%</strong>
                  </div>
                </div>
                <div className="tasks-kpi-card">
                  <div>
                    <span>Tareas Activas</span>
                    <strong>{data.active_tasks} / {data.total_tasks}</strong>
                  </div>
                </div>
                <div className="tasks-kpi-card">
                  <div>
                    <span>Vencidas</span>
                    <strong style={{ color: data.overdue?.length ? "#b91c1c" : "#0f172a" }}>
                      {data.overdue?.length || 0}
                    </strong>
                  </div>
                </div>
              </div>

              <div className="tasks-agent-box">
                <h3>Recomendaciones del Agente</h3>
                <ul style={{ margin: 0, paddingLeft: "18px", fontSize: "0.82rem", color: "#334155", display: "flex", flexDirection: "column", gap: "4px" }}>
                  {data.recommendations?.map((r, i) => <li key={i}>{r}</li>)}
                </ul>
              </div>

              {data.pending_reviews?.length > 0 && (
                <div className="tasks-agent-box">
                  <h3>Postulantes Pendientes por Revisar</h3>
                  <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                    {data.pending_reviews.map((p) => (
                      <div key={p.id} className="tasks-agent-row">
                        <div>
                          <strong style={{ fontSize: "0.84rem", color: "#0f172a" }}>{p.title}</strong>
                          <div style={{ fontSize: "0.76rem", color: "#64748b" }}>
                            {p.pending_count} postulante(s) esperando aprobación
                          </div>
                        </div>
                        <button
                          className="tasks-btn primary"
                          onClick={() => {
                            onOpenTaskVolunteers(p.id);
                            onClose();
                          }}
                        >
                          <Users size={13} /> Revisar
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {data.understaffed?.length > 0 && (
                <div className="tasks-agent-box">
                  <h3>Tareas Prioritarias / Próximas con Déficit</h3>
                  <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                    {data.understaffed.map((u) => (
                      <div key={u.id} className="tasks-agent-row">
                        <div>
                          <strong style={{ fontSize: "0.84rem", color: "#0f172a" }}>{u.title}</strong>
                          <div style={{ fontSize: "0.76rem", color: "#64748b" }}>
                            {u.city} · {u.current_volunteers}/{u.required_volunteers} voluntarios · Faltan {u.deficit}
                          </div>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                          {u.is_soon && (
                            <span className="task-chip warn"><Clock size={11} /> Próxima</span>
                          )}
                          <button
                            className="tasks-btn ai"
                            onClick={() => {
                              onOpenTaskVolunteers(u.id);
                              onClose();
                            }}
                          >
                            <Sparkles size={13} /> Sugerir IA
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {data.skill_gaps?.length > 0 && (
                <div className="tasks-agent-box">
                  <h3>Déficit de Habilidades</h3>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                    {data.skill_gaps.map((g, i) => (
                      <span key={i} className="task-chip danger">
                        <AlertTriangle size={11} /> {g.skill}: faltan {g.deficit}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div style={{ textAlign: "center", padding: "24px", color: "#64748b" }}>
              No se pudo cargar el análisis de tareas.
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button className="tasks-btn" onClick={onClose}>Cerrar</button>
          <button className="tasks-btn primary" onClick={onScan} disabled={scanning}>
            <Sparkles size={14} /> {scanning ? "Escaneando..." : "Generar Alertas Proactivas"}
          </button>
        </div>
      </div>
    </div>
  );
}
