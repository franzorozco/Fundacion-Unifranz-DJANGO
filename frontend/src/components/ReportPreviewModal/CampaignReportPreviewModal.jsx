import React, { useState } from "react";
import { X, FileDown, Activity, DollarSign, Target, User } from "lucide-react";
import "./ReportPreviewModal.css";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

export default function CampaignReportPreviewModal({ onClose, data }) {
  const { campaigns } = data;

  const activeCampaigns = campaigns.filter(c => c.status === "active");
  const inactiveCampaigns = campaigns.filter(c => c.status !== "active");

  const totalCollected = campaigns.reduce((sum, c) => sum + parseFloat(c.collected_amount || 0), 0);
  const totalGoal = campaigns.reduce((sum, c) => sum + parseFloat(c.goal_amount || 0), 0);

  const [toggles, setToggles] = useState({
    metrics: true,
    activeDir: true,
    inactiveDir: true,
    financials: true
  });

  const handleToggle = (key) => {
    setToggles(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const handleExport = () => {
    const doc = new jsPDF();
    const currentDate = new Date().toLocaleDateString("es-ES", { year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit" });
    
    // Header
    doc.setFillColor(236, 72, 153); // Rosa/Magenta para campañas
    doc.rect(0, 0, 210, 35, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(22);
    doc.text("FUNDACIÓN UNIFRANZ", 14, 22);
    doc.setFontSize(10);
    doc.text("Reporte Operativo de Campañas Sociales", 14, 29);
    doc.text(`Fecha: ${currentDate}`, 150, 29);

    let startY = 45;

    // 1. Metrics
    if (toggles.metrics) {
      doc.setTextColor(15, 23, 42);
      doc.setFontSize(14);
      doc.text("1. Resumen de Campañas", 14, startY);
      autoTable(doc, {
        startY: startY + 5,
        head: [["Métrica", "Valor"]],
        body: [
          ["Total de Campañas Registradas", `${campaigns.length}`],
          ["Campañas Activas", `${activeCampaigns.length}`],
          ["Monto Global Recaudado", `${totalCollected.toFixed(2)} Bs`],
          ["Monto Global Objetivo", `${totalGoal.toFixed(2)} Bs`]
        ],
        theme: "striped",
        headStyles: { fillColor: [236, 72, 153] }
      });
      startY = doc.lastAutoTable.finalY + 15;
    }

    // 2. Active Directory
    if (toggles.activeDir && activeCampaigns.length > 0) {
      if (startY > 230) { doc.addPage(); startY = 20; }
      doc.setTextColor(15, 23, 42);
      doc.setFontSize(14);
      doc.text("Campañas Activas en Progreso", 14, startY);
      
      const activeBody = activeCampaigns.map(c => [
        c.title.substring(0, 30),
        c.manager_detail ? c.manager_detail.username : "Sin asignar",
        c.total_volunteers || 0,
        `${parseFloat(c.collected_amount || 0).toFixed(2)} Bs`
      ]);

      autoTable(doc, {
        startY: startY + 5,
        head: [["Campaña", "Coordinador", "Voluntarios", "Recaudado"]],
        body: activeBody,
        theme: "striped",
        headStyles: { fillColor: [16, 185, 129] }
      });
      startY = doc.lastAutoTable.finalY + 15;
    }

    // 3. Financials
    if (toggles.financials && campaigns.length > 0) {
      if (startY > 230) { doc.addPage(); startY = 20; }
      doc.setTextColor(15, 23, 42);
      doc.setFontSize(14);
      doc.text("Desglose Financiero por Campaña", 14, startY);
      
      const finBody = campaigns.map(c => {
        const pct = c.goal_amount ? Math.round((c.collected_amount / c.goal_amount) * 100) : 0;
        return [
          c.title.substring(0, 30),
          `${parseFloat(c.goal_amount || 0).toFixed(2)} Bs`,
          `${parseFloat(c.collected_amount || 0).toFixed(2)} Bs`,
          `${pct}%`
        ];
      });

      autoTable(doc, {
        startY: startY + 5,
        head: [["Campaña", "Meta", "Recaudado", "Progreso"]],
        body: finBody,
        theme: "grid",
        headStyles: { fillColor: [139, 92, 246] }
      });
      startY = doc.lastAutoTable.finalY + 15;
    }

    // 4. Inactive Directory
    if (toggles.inactiveDir && inactiveCampaigns.length > 0) {
      if (startY > 230) { doc.addPage(); startY = 20; }
      doc.setTextColor(15, 23, 42);
      doc.setFontSize(14);
      doc.text("Historial de Campañas Finalizadas/Inactivas", 14, startY);
      
      const inactiveBody = inactiveCampaigns.map(c => [
        c.title.substring(0, 30),
        c.status,
        `${parseFloat(c.collected_amount || 0).toFixed(2)} Bs`
      ]);

      autoTable(doc, {
        startY: startY + 5,
        head: [["Campaña", "Estado", "Recaudación Final"]],
        body: inactiveBody,
        theme: "striped",
        headStyles: { fillColor: [239, 68, 68] }
      });
    }

    // Footer
    const totalPages = doc.internal.getNumberOfPages();
    for (let i = 1; i <= totalPages; i++) {
      doc.setPage(i);
      doc.setFontSize(8);
      doc.setTextColor(150);
      doc.text("Fundación Unifranz - Documento interno de campañas.", 14, 285);
      doc.text(`Página ${i} de ${totalPages}`, 180, 285);
    }

    doc.save(`Reporte_Campanas_${new Date().toISOString().slice(0,10)}.pdf`);
    onClose();
  };

  return (
    <div className="report-modal-overlay">
      <div className="report-modal">
        <div className="rm-header">
          <h2><FileDown size={24} color="#ec4899" /> Configuración de Reporte de Campañas</h2>
          <button className="rm-close" onClick={onClose}><X size={24} /></button>
        </div>

        <div className="rm-body">
          {/* Opciones */}
          <div className="rm-options">
            <h3>Secciones a incluir</h3>
            <div className="toggle-group">
              
              <label className="toggle-item">
                <div className="toggle-icon" style={{color: '#ec4899', background:'rgba(236,72,153,0.1)'}}><Activity size={18} /></div>
                <div className="toggle-text">
                  <strong>Resumen General</strong>
                  <span>Métricas globales</span>
                </div>
                <label className="switch">
                  <input type="checkbox" checked={toggles.metrics} onChange={() => handleToggle('metrics')} />
                  <span className="slider" style={toggles.metrics ? {background: "#ec4899"} : {}}></span>
                </label>
              </label>

              <label className="toggle-item">
                <div className="toggle-icon" style={{color: '#10b981', background:'rgba(16,185,129,0.1)'}}><Target size={18} /></div>
                <div className="toggle-text">
                  <strong>Campañas Activas</strong>
                  <span>Directorio en progreso</span>
                </div>
                <label className="switch">
                  <input type="checkbox" checked={toggles.activeDir} onChange={() => handleToggle('activeDir')} />
                  <span className="slider" style={toggles.activeDir ? {background: "#10b981"} : {}}></span>
                </label>
              </label>

              <label className="toggle-item">
                <div className="toggle-icon" style={{color: '#8b5cf6', background:'rgba(139,92,246,0.1)'}}><DollarSign size={18} /></div>
                <div className="toggle-text">
                  <strong>Desglose Financiero</strong>
                  <span>Recaudaciones y metas</span>
                </div>
                <label className="switch">
                  <input type="checkbox" checked={toggles.financials} onChange={() => handleToggle('financials')} />
                  <span className="slider" style={toggles.financials ? {background: "#8b5cf6"} : {}}></span>
                </label>
              </label>

              <label className="toggle-item">
                <div className="toggle-icon" style={{color: '#ef4444', background:'rgba(239,68,68,0.1)'}}><Activity size={18} /></div>
                <div className="toggle-text">
                  <strong>Historial (Inactivas)</strong>
                  <span>Campañas finalizadas</span>
                </div>
                <label className="switch">
                  <input type="checkbox" checked={toggles.inactiveDir} onChange={() => handleToggle('inactiveDir')} />
                  <span className="slider" style={toggles.inactiveDir ? {background: "#ef4444"} : {}}></span>
                </label>
              </label>

            </div>

            <div className="rm-actions">
              <button className="btn-export" style={{background: "linear-gradient(135deg, #ec4899, #db2777)"}} onClick={handleExport}>
                <FileDown size={18} /> Descargar PDF Final
              </button>
            </div>
          </div>

          {/* Previsualización Visual */}
          <div className="rm-preview-container">
            <div className="paper-sheet">
              <div className="pdf-header" style={{borderBottomColor: "#ec4899"}}>
                <h1 style={{color: "#ec4899"}}>FUNDACIÓN UNIFRANZ</h1>
                <p>Reporte Operativo de Campañas Sociales • {new Date().toLocaleDateString()}</p>
              </div>

              {toggles.metrics && (
                <div className="pdf-section">
                  <h2>1. Resumen General</h2>
                  <div className="pdf-grid">
                    <div className="pdf-metric"><h4>Total Campañas</h4><p>{campaigns.length}</p></div>
                    <div className="pdf-metric"><h4>Activas</h4><p style={{color: "#10b981"}}>{activeCampaigns.length}</p></div>
                    <div className="pdf-metric"><h4>Total Recaudado</h4><p style={{color: "#8b5cf6"}}>{totalCollected.toFixed(2)} Bs</p></div>
                  </div>
                </div>
              )}

              {toggles.activeDir && (
                <div className="pdf-section">
                  <h2>Campañas Activas en Progreso</h2>
                  <table className="pdf-table">
                    <thead><tr><th>Campaña</th><th>Coordinador</th><th>Voluntarios</th></tr></thead>
                    <tbody>
                      {activeCampaigns.slice(0,3).map(c => (
                        <tr key={c.id}><td>{c.title.substring(0,30)}</td><td>{c.manager_detail?.username || "N/A"}</td><td>{c.total_volunteers || 0}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {toggles.financials && (
                <div className="pdf-section">
                  <h2>Desglose Financiero por Campaña</h2>
                  <table className="pdf-table">
                    <thead><tr><th>Campaña</th><th>Meta</th><th>Recaudado</th></tr></thead>
                    <tbody>
                      {campaigns.slice(0,3).map(c => (
                        <tr key={c.id}><td>{c.title.substring(0,30)}</td><td>{c.goal_amount} Bs</td><td>{c.collected_amount} Bs</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {toggles.inactiveDir && inactiveCampaigns.length > 0 && (
                <div className="pdf-section">
                  <h2>Historial de Campañas (Inactivas)</h2>
                  <table className="pdf-table">
                    <thead><tr><th>Campaña</th><th>Estado</th><th>Final Recaudado</th></tr></thead>
                    <tbody>
                      {inactiveCampaigns.slice(0,3).map(c => (
                        <tr key={c.id}><td>{c.title.substring(0,30)}</td><td>{c.status}</td><td>{c.collected_amount} Bs</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {(!toggles.metrics && !toggles.activeDir && !toggles.financials && !toggles.inactiveDir) && (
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
