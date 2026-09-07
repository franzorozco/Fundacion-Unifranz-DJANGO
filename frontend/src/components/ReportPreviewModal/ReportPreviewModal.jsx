import React, { useState } from "react";
import { X, FileDown, PieChart, Activity, ClipboardList, DollarSign, AlertCircle } from "lucide-react";
import "./ReportPreviewModal.css";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

export default function ReportPreviewModal({ onClose, data }) {
  const { totalRecaudadoBs, campañasActivas, activeVolunteers, pendingTasks, pendingRequests, campaigns, donaciones, tasks, aidRequests } = data;

  const [toggles, setToggles] = useState({
    metrics: true,
    campaigns: true,
    donations: true,
    tasks: true,
    requests: true
  });

  const handleToggle = (key) => {
    setToggles(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const handleExport = () => {
    const doc = new jsPDF();
    const currentDate = new Date().toLocaleDateString("es-ES", { year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit" });
    
    // Header
    doc.setFillColor(20, 184, 166);
    doc.rect(0, 0, 210, 35, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(22);
    doc.text("FUNDACIÓN UNIFRANZ", 14, 22);
    doc.setFontSize(10);
    doc.text("Reporte Ejecutivo de Gestión Operativa", 14, 29);
    doc.text(`Fecha: ${currentDate}`, 150, 29);

    let startY = 45;

    // 1. Metrics
    if (toggles.metrics) {
      doc.setTextColor(15, 23, 42);
      doc.setFontSize(14);
      doc.text("1. Resumen Ejecutivo (Métricas Clave)", 14, startY);
      autoTable(doc, {
        startY: startY + 5,
        head: [["Métrica del Sistema", "Valor Actual"]],
        body: [
          ["Monto Total Recaudado", `${totalRecaudadoBs.toFixed(2)} Bs`],
          ["Campañas Activas", `${campañasActivas}`],
          ["Voluntarios Oficiales Activos", `${activeVolunteers}`],
          ["Tareas Logísticas Pendientes/Activas", `${pendingTasks}`],
          ["Solicitudes de Ayuda (Pendientes)", `${pendingRequests}`],
        ],
        theme: "striped",
        headStyles: { fillColor: [20, 184, 166] }
      });
      startY = doc.lastAutoTable.finalY + 15;
    }

    // 2. Campaigns
    if (toggles.campaigns && campaigns.length > 0) {
      if (startY > 250) { doc.addPage(); startY = 20; }
      doc.setTextColor(15, 23, 42);
      doc.setFontSize(14);
      doc.text("Desglose de Campañas", 14, startY);
      
      const campBody = campaigns.map(c => [
        c.title.substring(0, 30),
        c.status === "active" ? "Activo" : "Inactivo",
        `${parseFloat(c.goal_amount || 0).toFixed(2)} Bs`,
        `${parseFloat(c.collected_amount || 0).toFixed(2)} Bs`
      ]);

      autoTable(doc, {
        startY: startY + 5,
        head: [["Campaña", "Estado", "Meta", "Recaudado"]],
        body: campBody,
        theme: "grid",
        headStyles: { fillColor: [59, 130, 246] }
      });
      startY = doc.lastAutoTable.finalY + 15;
    }

    // 3. Donations
    if (toggles.donations && donaciones.length > 0) {
      if (startY > 250) { doc.addPage(); startY = 20; }
      doc.setTextColor(15, 23, 42);
      doc.setFontSize(14);
      doc.text("Historial de Donaciones", 14, startY);
      
      const donBody = donaciones.slice(0, 15).map(d => [
        d.donor?.username || "Anónimo",
        d.destination_type === "campaign" ? "Campaña" : "General",
        `${parseFloat(d.amount || 0).toFixed(2)} Bs`,
        d.status
      ]);

      autoTable(doc, {
        startY: startY + 5,
        head: [["Donante", "Destino", "Monto", "Estado"]],
        body: donBody,
        theme: "striped",
        headStyles: { fillColor: [236, 72, 153] }
      });
      startY = doc.lastAutoTable.finalY + 15;
    }

    // 4. Tasks
    if (toggles.tasks && tasks.length > 0) {
      if (startY > 250) { doc.addPage(); startY = 20; }
      doc.setTextColor(15, 23, 42);
      doc.setFontSize(14);
      doc.text("Tareas Logísticas Recientes", 14, startY);
      
      const taskBody = tasks.slice(0, 10).map(t => [
        t.title.substring(0, 40),
        t.status,
        t.required_volunteers
      ]);

      autoTable(doc, {
        startY: startY + 5,
        head: [["Título", "Estado", "Vols Requeridos"]],
        body: taskBody,
        theme: "grid",
        headStyles: { fillColor: [245, 158, 11] }
      });
      startY = doc.lastAutoTable.finalY + 15;
    }

    // 5. Requests
    if (toggles.requests && aidRequests.length > 0) {
      if (startY > 250) { doc.addPage(); startY = 20; }
      doc.setTextColor(15, 23, 42);
      doc.setFontSize(14);
      doc.text("Solicitudes de Ayuda Pendientes", 14, startY);
      
      const reqBody = aidRequests.slice(0, 10).map(r => [
        r.title.substring(0, 40),
        r.category,
        r.city,
        r.status
      ]);

      autoTable(doc, {
        startY: startY + 5,
        head: [["Solicitud", "Categoría", "Ciudad", "Estado"]],
        body: reqBody,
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
      doc.text("Fundación Unifranz - Documento generado automáticamente.", 14, 285);
      doc.text(`Página ${i} de ${totalPages}`, 180, 285);
    }

    doc.save(`Reporte_Operativo_${new Date().toISOString().slice(0,10)}.pdf`);
    onClose();
  };

  return (
    <div className="report-modal-overlay">
      <div className="report-modal">
        <div className="rm-header">
          <h2><FileDown size={24} color="#14b8a6" /> Configuración de Reporte PDF</h2>
          <button className="rm-close" onClick={onClose}><X size={24} /></button>
        </div>

        <div className="rm-body">
          {/* Opciones */}
          <div className="rm-options">
            <h3>Secciones a incluir</h3>
            <div className="toggle-group">
              
              <label className="toggle-item">
                <div className="toggle-icon"><PieChart size={18} /></div>
                <div className="toggle-text">
                  <strong>Resumen Ejecutivo</strong>
                  <span>Métricas y KPIs generales</span>
                </div>
                <label className="switch">
                  <input type="checkbox" checked={toggles.metrics} onChange={() => handleToggle('metrics')} />
                  <span className="slider"></span>
                </label>
              </label>

              <label className="toggle-item">
                <div className="toggle-icon" style={{color: '#3b82f6', background:'rgba(59,130,246,0.1)'}}><Activity size={18} /></div>
                <div className="toggle-text">
                  <strong>Campañas</strong>
                  <span>Desglose y progreso de meta</span>
                </div>
                <label className="switch">
                  <input type="checkbox" checked={toggles.campaigns} onChange={() => handleToggle('campaigns')} />
                  <span className="slider"></span>
                </label>
              </label>

              <label className="toggle-item">
                <div className="toggle-icon" style={{color: '#ec4899', background:'rgba(236,72,153,0.1)'}}><DollarSign size={18} /></div>
                <div className="toggle-text">
                  <strong>Donaciones</strong>
                  <span>Historial reciente</span>
                </div>
                <label className="switch">
                  <input type="checkbox" checked={toggles.donations} onChange={() => handleToggle('donations')} />
                  <span className="slider"></span>
                </label>
              </label>

              <label className="toggle-item">
                <div className="toggle-icon" style={{color: '#f59e0b', background:'rgba(245,158,11,0.1)'}}><ClipboardList size={18} /></div>
                <div className="toggle-text">
                  <strong>Tareas Logísticas</strong>
                  <span>Operativos pendientes/activos</span>
                </div>
                <label className="switch">
                  <input type="checkbox" checked={toggles.tasks} onChange={() => handleToggle('tasks')} />
                  <span className="slider"></span>
                </label>
              </label>

              <label className="toggle-item">
                <div className="toggle-icon" style={{color: '#ef4444', background:'rgba(239,68,68,0.1)'}}><AlertCircle size={18} /></div>
                <div className="toggle-text">
                  <strong>Solicitudes de Ayuda</strong>
                  <span>Casos reportados</span>
                </div>
                <label className="switch">
                  <input type="checkbox" checked={toggles.requests} onChange={() => handleToggle('requests')} />
                  <span className="slider"></span>
                </label>
              </label>

            </div>

            <div className="rm-actions">
              <button className="btn-export" onClick={handleExport}>
                <FileDown size={18} /> Descargar PDF Final
              </button>
            </div>
          </div>

          {/* Previsualización Visual */}
          <div className="rm-preview-container">
            <div className="paper-sheet">
              <div className="pdf-header">
                <h1>FUNDACIÓN UNIFRANZ</h1>
                <p>Reporte Ejecutivo de Gestión Operativa • {new Date().toLocaleDateString()}</p>
              </div>

              {toggles.metrics && (
                <div className="pdf-section">
                  <h2>1. Resumen Ejecutivo</h2>
                  <div className="pdf-grid">
                    <div className="pdf-metric"><h4>Recaudación</h4><p>{totalRecaudadoBs.toFixed(2)} Bs</p></div>
                    <div className="pdf-metric"><h4>Campañas Activas</h4><p>{campañasActivas}</p></div>
                    <div className="pdf-metric"><h4>Voluntarios Disp.</h4><p>{activeVolunteers}</p></div>
                    <div className="pdf-metric"><h4>Tareas Pendientes</h4><p>{pendingTasks}</p></div>
                  </div>
                </div>
              )}

              {toggles.campaigns && (
                <div className="pdf-section">
                  <h2>Desglose de Campañas</h2>
                  <table className="pdf-table">
                    <thead><tr><th>Campaña</th><th>Estado</th><th>Meta</th><th>Recaudado</th></tr></thead>
                    <tbody>
                      {campaigns.slice(0,3).map(c => (
                        <tr key={c.id}><td>{c.title.substring(0,30)}</td><td>{c.status}</td><td>{c.goal_amount}</td><td>{c.collected_amount}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {toggles.donations && (
                <div className="pdf-section">
                  <h2>Historial de Donaciones</h2>
                  <table className="pdf-table">
                    <thead><tr><th>Donante</th><th>Monto</th><th>Estado</th></tr></thead>
                    <tbody>
                      {donaciones.slice(0,3).map(d => (
                        <tr key={d.id}><td>{d.donor?.username || "Anónimo"}</td><td>{d.amount} Bs</td><td>{d.status}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {toggles.tasks && (
                <div className="pdf-section">
                  <h2>Tareas Logísticas</h2>
                  <table className="pdf-table">
                    <thead><tr><th>Título</th><th>Estado</th><th>Vols. Req.</th></tr></thead>
                    <tbody>
                      {tasks.slice(0,3).map(t => (
                        <tr key={t.id}><td>{t.title.substring(0,30)}</td><td>{t.status}</td><td>{t.required_volunteers}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {toggles.requests && (
                <div className="pdf-section">
                  <h2>Solicitudes de Ayuda</h2>
                  <table className="pdf-table">
                    <thead><tr><th>Solicitud</th><th>Categoría</th><th>Ciudad</th></tr></thead>
                    <tbody>
                      {aidRequests.slice(0,3).map(r => (
                        <tr key={r.id}><td>{r.title.substring(0,30)}</td><td>{r.category}</td><td>{r.city}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {(!toggles.metrics && !toggles.campaigns && !toggles.donations && !toggles.tasks && !toggles.requests) && (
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
