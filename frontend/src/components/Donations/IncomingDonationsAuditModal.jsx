import React from "react";
import { Sparkles, Truck, Clock, Eye, Coins } from "lucide-react";

export default function IncomingDonationsAuditModal({
  isOpen,
  onClose,
  data,
  loading,
  scanning,
  onScan,
  onOpenReviewById,
  onOpenPickupById,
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
            <h2>Agente Auditor de Donaciones Entrantes</h2>
            <p style={{ margin: "2px 0 0", fontSize: "0.78rem", color: "#64748b" }}>
              Priorización de validaciones pendientes, recojos sin asignar y entregas listas para inventario
            </p>
          </div>
          <button className="cancel-btn" onClick={onClose}>✕</button>
        </div>

        <div style={{ padding: "16px 20px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "12px" }}>
          {loading ? (
            <div style={{ textAlign: "center", padding: "30px", color: "#64748b" }}>
              Auditando bandeja de donaciones...
            </div>
          ) : data ? (
            <>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: "10px" }}>
                <div className="don-kpi-card">
                  <div>
                    <span>Salud Bandeja</span>
                    <strong>{data.health_score}/100</strong>
                  </div>
                </div>
                <div className="don-kpi-card">
                  <div>
                    <span>Pendientes</span>
                    <strong>{data.pending_count}</strong>
                  </div>
                </div>
                <div className="don-kpi-card">
                  <div>
                    <span>Recojos Sin Asignar</span>
                    <strong style={{ color: data.pickup_unassigned?.length ? "#b91c1c" : "#0f172a" }}>
                      {data.pickup_unassigned?.length || 0}
                    </strong>
                  </div>
                </div>
                <div className="don-kpi-card">
                  <div>
                    <span>Listas p/ Recibir</span>
                    <strong>{data.ready_to_receive?.length || 0}</strong>
                  </div>
                </div>
              </div>

              <div className="don-agent-box">
                <h3>Recomendaciones del Agente</h3>
                <ul style={{ margin: 0, paddingLeft: "18px", fontSize: "0.82rem", color: "#334155", display: "flex", flexDirection: "column", gap: "4px" }}>
                  {data.recommendations?.map((r, i) => <li key={i}>{r}</li>)}
                </ul>
              </div>

              {data.pickup_unassigned?.length > 0 && (
                <div className="don-agent-box">
                  <h3>Recojos a Domicilio Sin Voluntario Asignado</h3>
                  <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                    {data.pickup_unassigned.map((p) => (
                      <div key={p.id} className="don-agent-row">
                        <div>
                          <strong style={{ fontSize: "0.84rem", color: "#0f172a" }}>
                            Donación #{p.id} · {p.donor}
                          </strong>
                          <div style={{ fontSize: "0.76rem", color: "#64748b" }}>
                            {p.address} · {p.items_count} ítem(s)
                          </div>
                        </div>
                        <button
                          className="don-btn ai"
                          onClick={() => {
                            onOpenPickupById(p.id);
                            onClose();
                          }}
                        >
                          <Truck size={13} /> Asignar
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {data.high_value_pending?.length > 0 && (
                <div className="don-agent-box">
                  <h3>Aportes Monetarios Significativos Pendientes</h3>
                  <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                    {data.high_value_pending.map((h) => (
                      <div key={h.id} className="don-agent-row">
                        <div>
                          <strong style={{ fontSize: "0.84rem", color: "#0f172a" }}>
                            Donación #{h.id} · {h.donor} ({h.amount.toLocaleString()} Bs)
                          </strong>
                          <div style={{ fontSize: "0.76rem", color: "#64748b" }}>{h.campaign}</div>
                        </div>
                        <button
                          className="don-btn primary"
                          onClick={() => {
                            onOpenReviewById(h.id);
                            onClose();
                          }}
                        >
                          <Coins size={13} /> Validar
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {data.aging_pending?.length > 0 && (
                <div className="don-agent-box">
                  <h3>Pendientes con Mayor Demora</h3>
                  <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                    {data.aging_pending.map((a) => (
                      <div key={a.id} className="don-agent-row">
                        <div>
                          <strong style={{ fontSize: "0.84rem", color: "#0f172a" }}>
                            Donación #{a.id} · {a.donor}
                          </strong>
                          <div style={{ fontSize: "0.76rem", color: "#64748b" }}>
                            <Clock size={11} style={{ verticalAlign: "middle" }} /> {a.age_hours}h esperando · {a.campaign}
                          </div>
                        </div>
                        <button
                          className="don-btn"
                          onClick={() => {
                            onOpenReviewById(a.id);
                            onClose();
                          }}
                        >
                          <Eye size={13} /> Revisar
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div style={{ textAlign: "center", padding: "24px", color: "#64748b" }}>
              No se pudo obtener el diagnóstico.
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button className="don-btn" onClick={onClose}>Cerrar</button>
          <button className="don-btn primary" onClick={onScan} disabled={scanning}>
            <Sparkles size={14} /> {scanning ? "Escaneando..." : "Generar Alertas Proactivas"}
          </button>
        </div>
      </div>
    </div>
  );
}
