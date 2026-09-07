import React, { useState } from "react";
import { X, FileDown, ClipboardList, Clock, CheckCircle } from "lucide-react";
import "./ReportPreviewModal.css";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

export default function RequestsReportPreviewModal({ onClose, data }) {
  const { applications } = data;

  const pendingApps = applications.filter(a => a.status === "applied");
  const historyApps = applications.filter(a => a.status !== "applied");

  const [toggles, setToggles] = useState({
    metrics: true,
    pendingList: true,
    historyList: true
  });

  const handleToggle = (key) => {
    setToggles(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const statusLabels = {
    applied: "Pendiente",
    approved: "Aprobada",
    rejected: "Rechazada",
    completed: "Completada"
  };

  const handleExport = () => {
    const doc = new jsPDF();
    const currentDate = new Date().toLocaleDateString("es-ES", { year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit" });
    
    // Header
    doc.setFillColor(16, 185, 129); // Verde esmeralda para postulaciones
    doc.rect(0, 0, 210, 35, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(22);
    doc.text("FUNDACIÓN UNIFRANZ", 14, 22);
    doc.setFontSize(10);
    doc.text("Reporte de Postulaciones y Voluntariado", 14, 29);
    doc.text(`Fecha: ${currentDate}`, 150, 29);

    let startY = 45;

    // 1. Metrics
    if (toggles.metrics) {
      doc.setTextColor(15, 23, 42);
      doc.setFontSize(14);
      doc.text("1. Resumen de Postulaciones", 14, startY);
      autoTable(doc, {
        startY: startY + 5,
        head: [["Estado", "Cantidad"]],
        body: [
          ["Total de Postulaciones Registradas", `${applications.length}`],
          ["Pendientes de Evaluación", `${pendingApps.length}`],
          ["Postulaciones Aprobadas", `${applications.filter(a => a.status === 'approved').length}`],
          ["Postulaciones Rechazadas", `${applications.filter(a => a.status === 'rejected').length}`]
        ],
        theme: "striped",
        headStyles: { fillColor: [16, 185, 129] }
      });
      startY = doc.lastAutoTable.finalY + 15;
    }

    // 2. Pending List
    if (toggles.pendingList && pendingApps.length > 0) {
      if (startY > 230) { doc.addPage(); startY = 20; }
      doc.setTextColor(15, 23, 42);
      doc.setFontSize(14);
      doc.text("Postulaciones Pendientes de Evaluación", 14, startY);
      
      const pendingBody = pendingApps.map(a => [
        a.user?.username || "Usuario Desconocido",
        a.activity?.title ? a.activity.title.substring(0, 25) : "Sin Actividad",
        new Date(a.applied_at).toLocaleDateString(),
        a.agent_evaluation ? `${a.agent_evaluation.score}% Match` : "N/A"
      ]);

      autoTable(doc, {
        startY: startY + 5,
        head: [["Voluntario", "Actividad", "Fecha", "IA Score"]],
        body: pendingBody,
        theme: "grid",
        headStyles: { fillColor: [245, 158, 11] }
      });
      startY = doc.lastAutoTable.finalY + 15;
    }

    // 3. History List
    if (toggles.historyList && historyApps.length > 0) {
      if (startY > 230) { doc.addPage(); startY = 20; }
      doc.setTextColor(15, 23, 42);
      doc.setFontSize(14);
      doc.text("Historial de Evaluaciones", 14, startY);
      
      const historyBody = historyApps.map(a => [
        a.user?.username || "Desconocido",
        a.activity?.title ? a.activity.title.substring(0, 25) : "Sin Actividad",
        statusLabels[a.status] || a.status,
        a.admin_comment ? a.admin_comment.substring(0, 30) : "Sin comentario"
      ]);

      autoTable(doc, {
        startY: startY + 5,
        head: [["Voluntario", "Actividad", "Decisión", "Comentario"]],
        body: historyBody,
        theme: "striped",
        headStyles: { fillColor: [59, 130, 246] }
      });
    }

    // Footer
    const totalPages = doc.internal.getNumberOfPages();
    for (let i = 1; i <= totalPages; i++) {
      doc.setPage(i);
      doc.setFontSize(8);
      doc.setTextColor(150);
      doc.text("Fundación Unifranz - Documento interno de control de voluntariado.", 14, 285);
      doc.text(`Página ${i} de ${totalPages}`, 180, 285);
    }

    doc.save(`Reporte_Postulaciones_${new Date().toISOString().slice(0,10)}.pdf`);
    onClose();
  };

  return (
    <div className="report-modal-overlay">
      <div className="report-modal">
        <div className="rm-header">
          <h2><FileDown size={24} color="#10b981" /> Reporte de Postulantes</h2>
          <button className="rm-close" onClick={onClose}><X size={24} /></button>
        </div>

        <div className="rm-body">
          {/* Opciones */}
          <div className="rm-options">
            <h3>Secciones a incluir</h3>
            <div className="toggle-group">
              
              <label className="toggle-item">
                <div className="toggle-icon" style={{color: '#10b981', background:'rgba(16,185,129,0.1)'}}><ClipboardList size={18} /></div>
                <div className="toggle-text">
                  <strong>Resumen General</strong>
                  <span>Métricas de estado</span>
                </div>
                <label className="switch">
                  <input type="checkbox" checked={toggles.metrics} onChange={() => handleToggle('metrics')} />
                  <span className="slider" style={toggles.metrics ? {background: "#10b981"} : {}}></span>
                </label>
              </label>

              <label className="toggle-item">
                <div className="toggle-icon" style={{color: '#f59e0b', background:'rgba(245,158,11,0.1)'}}><Clock size={18} /></div>
                <div className="toggle-text">
                  <strong>En Espera (Pendientes)</strong>
                  <span>Por evaluar</span>
                </div>
                <label className="switch">
                  <input type="checkbox" checked={toggles.pendingList} onChange={() => handleToggle('pendingList')} />
                  <span className="slider" style={toggles.pendingList ? {background: "#f59e0b"} : {}}></span>
                </label>
              </label>

              <label className="toggle-item">
                <div className="toggle-icon" style={{color: '#3b82f6', background:'rgba(59,130,246,0.1)'}}><CheckCircle size={18} /></div>
                <div className="toggle-text">
                  <strong>Historial de Evaluaciones</strong>
                  <span>Decisiones tomadas</span>
                </div>
                <label className="switch">
                  <input type="checkbox" checked={toggles.historyList} onChange={() => handleToggle('historyList')} />
                  <span className="slider" style={toggles.historyList ? {background: "#3b82f6"} : {}}></span>
                </label>
              </label>

            </div>

            <div className="rm-actions">
              <button className="btn-export" style={{background: "linear-gradient(135deg, #10b981, #059669)"}} onClick={handleExport}>
                <FileDown size={18} /> Descargar PDF Final
              </button>
            </div>
          </div>

          {/* Previsualización Visual */}
          <div className="rm-preview-container">
            <div className="paper-sheet">
              <div className="pdf-header" style={{borderBottomColor: "#10b981"}}>
                <h1 style={{color: "#10b981"}}>FUNDACIÓN UNIFRANZ</h1>
                <p>Reporte de Postulaciones y Voluntariado • {new Date().toLocaleDateString()}</p>
              </div>

              {toggles.metrics && (
                <div className="pdf-section">
                  <h2>1. Resumen de Postulaciones</h2>
                  <div className="pdf-grid">
                    <div className="pdf-metric"><h4>Total Registradas</h4><p>{applications.length}</p></div>
                    <div className="pdf-metric"><h4>Pendientes</h4><p style={{color: "#f59e0b"}}>{pendingApps.length}</p></div>
                    <div className="pdf-metric"><h4>Aprobadas</h4><p style={{color: "#10b981"}}>{applications.filter(a => a.status === 'approved').length}</p></div>
                  </div>
                </div>
              )}

              {toggles.pendingList && (
                <div className="pdf-section">
                  <h2>Postulaciones Pendientes de Evaluación</h2>
                  <table className="pdf-table">
                    <thead><tr><th>Voluntario</th><th>Actividad</th><th>Fecha</th><th>IA Match</th></tr></thead>
                    <tbody>
                      {pendingApps.slice(0,3).map(a => (
                        <tr key={a.id}>
                          <td>{a.user?.username || "N/A"}</td>
                          <td>{a.activity?.title ? a.activity.title.substring(0,25) : "N/A"}</td>
                          <td>{new Date(a.applied_at).toLocaleDateString()}</td>
                          <td>{a.agent_evaluation?.score ? `${a.agent_evaluation.score}%` : "N/A"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {toggles.historyList && historyApps.length > 0 && (
                <div className="pdf-section">
                  <h2>Historial de Evaluaciones</h2>
                  <table className="pdf-table">
                    <thead><tr><th>Voluntario</th><th>Actividad</th><th>Decisión</th><th>Comentario Admin</th></tr></thead>
                    <tbody>
                      {historyApps.slice(0,3).map(a => (
                        <tr key={a.id}>
                          <td>{a.user?.username || "N/A"}</td>
                          <td>{a.activity?.title ? a.activity.title.substring(0,25) : "N/A"}</td>
                          <td>{statusLabels[a.status] || a.status}</td>
                          <td>{a.admin_comment ? a.admin_comment.substring(0, 30) : "N/A"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {(!toggles.metrics && !toggles.pendingList && !toggles.historyList) && (
                <div style={{textAlign: "center", color: "#94a3b8", padding: "50px 0"}}>
                  Selecciona al menos una sección en el panel izquierdo.
                </div>
              )}

            </div>
          </div>

        </div>
      </div>
    </div>
  );
}
