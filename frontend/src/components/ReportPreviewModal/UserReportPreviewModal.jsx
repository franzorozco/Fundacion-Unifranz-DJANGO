import React, { useState } from "react";
import { X, FileDown, Users, ShieldAlert, UserCheck, UserMinus } from "lucide-react";
import "./ReportPreviewModal.css";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

export default function UserReportPreviewModal({ onClose, data }) {
  const { users, roles } = data;

  const activeUsers = users.filter(u => u.is_active);
  const inactiveUsers = users.filter(u => !u.is_active);

  // Mapeo de distribución de roles (solo activos)
  const roleDistribution = {};
  roles.forEach(r => {
    roleDistribution[r.name] = activeUsers.filter(u => u.role?.name === r.name).length;
  });

  const [toggles, setToggles] = useState({
    metrics: true,
    roles: true,
    activeDir: true,
    inactiveDir: true
  });

  const handleToggle = (key) => {
    setToggles(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const handleExport = () => {
    const doc = new jsPDF();
    const currentDate = new Date().toLocaleDateString("es-ES", { year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit" });
    
    // Header
    doc.setFillColor(59, 130, 246); // Azul para usuarios
    doc.rect(0, 0, 210, 35, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(22);
    doc.text("FUNDACIÓN UNIFRANZ", 14, 22);
    doc.setFontSize(10);
    doc.text("Reporte Ejecutivo de Administración de Usuarios", 14, 29);
    doc.text(`Fecha: ${currentDate}`, 150, 29);

    let startY = 45;

    // 1. Metrics
    if (toggles.metrics) {
      doc.setTextColor(15, 23, 42);
      doc.setFontSize(14);
      doc.text("1. Resumen General", 14, startY);
      autoTable(doc, {
        startY: startY + 5,
        head: [["Métrica de Personal", "Valor Actual"]],
        body: [
          ["Total de Cuentas en Sistema", `${users.length}`],
          ["Usuarios Activos", `${activeUsers.length} (${((activeUsers.length/users.length)*100).toFixed(1)}%)`],
          ["Usuarios Dados de Baja (Inactivos)", `${inactiveUsers.length} (${((inactiveUsers.length/users.length)*100).toFixed(1)}%)`]
        ],
        theme: "striped",
        headStyles: { fillColor: [59, 130, 246] }
      });
      startY = doc.lastAutoTable.finalY + 15;
    }

    // 2. Roles
    if (toggles.roles) {
      if (startY > 250) { doc.addPage(); startY = 20; }
      doc.setTextColor(15, 23, 42);
      doc.setFontSize(14);
      doc.text("Distribución de Roles (Usuarios Activos)", 14, startY);
      
      const roleBody = Object.entries(roleDistribution).map(([roleName, count]) => [
        roleName,
        count
      ]).filter(r => r[1] > 0);

      autoTable(doc, {
        startY: startY + 5,
        head: [["Rol / Privilegio", "Cantidad Asignada"]],
        body: roleBody,
        theme: "grid",
        headStyles: { fillColor: [139, 92, 246] }
      });
      startY = doc.lastAutoTable.finalY + 15;
    }

    // 3. Active Directory
    if (toggles.activeDir && activeUsers.length > 0) {
      if (startY > 230) { doc.addPage(); startY = 20; }
      doc.setTextColor(15, 23, 42);
      doc.setFontSize(14);
      doc.text("Directorio de Usuarios Activos", 14, startY);
      
      const activeBody = activeUsers.map(u => [
        u.username,
        u.email || "Sin email",
        u.role?.name || "Sin rol"
      ]);

      autoTable(doc, {
        startY: startY + 5,
        head: [["Usuario", "Correo Electrónico", "Rol"]],
        body: activeBody,
        theme: "striped",
        headStyles: { fillColor: [16, 185, 129] }
      });
      startY = doc.lastAutoTable.finalY + 15;
    }

    // 4. Inactive Directory
    if (toggles.inactiveDir && inactiveUsers.length > 0) {
      if (startY > 230) { doc.addPage(); startY = 20; }
      doc.setTextColor(15, 23, 42);
      doc.setFontSize(14);
      doc.text("Registro de Bajas / Inactivos", 14, startY);
      
      const inactiveBody = inactiveUsers.map(u => [
        u.username,
        u.email || "Sin email",
        u.role?.name || "Sin rol"
      ]);

      autoTable(doc, {
        startY: startY + 5,
        head: [["Usuario Inactivo", "Correo Electrónico", "Último Rol Conocido"]],
        body: inactiveBody,
        theme: "grid",
        headStyles: { fillColor: [239, 68, 68] }
      });
    }

    // Footer
    const totalPages = doc.internal.getNumberOfPages();
    for (let i = 1; i <= totalPages; i++) {
      doc.setPage(i);
      doc.setFontSize(8);
      doc.setTextColor(150);
      doc.text("Fundación Unifranz - Documento interno de administración.", 14, 285);
      doc.text(`Página ${i} de ${totalPages}`, 180, 285);
    }

    doc.save(`Reporte_Usuarios_${new Date().toISOString().slice(0,10)}.pdf`);
    onClose();
  };

  return (
    <div className="report-modal-overlay">
      <div className="report-modal">
        <div className="rm-header">
          <h2><FileDown size={24} color="#3b82f6" /> Configuración de Reporte de Usuarios</h2>
          <button className="rm-close" onClick={onClose}><X size={24} /></button>
        </div>

        <div className="rm-body">
          {/* Opciones */}
          <div className="rm-options">
            <h3>Secciones a incluir</h3>
            <div className="toggle-group">
              
              <label className="toggle-item">
                <div className="toggle-icon" style={{color: '#3b82f6', background:'rgba(59,130,246,0.1)'}}><Users size={18} /></div>
                <div className="toggle-text">
                  <strong>Métricas Generales</strong>
                  <span>Totales de cuentas</span>
                </div>
                <label className="switch">
                  <input type="checkbox" checked={toggles.metrics} onChange={() => handleToggle('metrics')} />
                  <span className="slider" style={toggles.metrics ? {background: "#3b82f6"} : {}}></span>
                </label>
              </label>

              <label className="toggle-item">
                <div className="toggle-icon" style={{color: '#8b5cf6', background:'rgba(139,92,246,0.1)'}}><ShieldAlert size={18} /></div>
                <div className="toggle-text">
                  <strong>Distribución de Roles</strong>
                  <span>Niveles de privilegio</span>
                </div>
                <label className="switch">
                  <input type="checkbox" checked={toggles.roles} onChange={() => handleToggle('roles')} />
                  <span className="slider" style={toggles.roles ? {background: "#8b5cf6"} : {}}></span>
                </label>
              </label>

              <label className="toggle-item">
                <div className="toggle-icon" style={{color: '#10b981', background:'rgba(16,185,129,0.1)'}}><UserCheck size={18} /></div>
                <div className="toggle-text">
                  <strong>Directorio de Activos</strong>
                  <span>Usuarios vigentes</span>
                </div>
                <label className="switch">
                  <input type="checkbox" checked={toggles.activeDir} onChange={() => handleToggle('activeDir')} />
                  <span className="slider" style={toggles.activeDir ? {background: "#10b981"} : {}}></span>
                </label>
              </label>

              <label className="toggle-item">
                <div className="toggle-icon" style={{color: '#ef4444', background:'rgba(239,68,68,0.1)'}}><UserMinus size={18} /></div>
                <div className="toggle-text">
                  <strong>Registro de Bajas</strong>
                  <span>Usuarios inactivos</span>
                </div>
                <label className="switch">
                  <input type="checkbox" checked={toggles.inactiveDir} onChange={() => handleToggle('inactiveDir')} />
                  <span className="slider" style={toggles.inactiveDir ? {background: "#ef4444"} : {}}></span>
                </label>
              </label>

            </div>

            <div className="rm-actions">
              <button className="btn-export" style={{background: "linear-gradient(135deg, #3b82f6, #2563eb)"}} onClick={handleExport}>
                <FileDown size={18} /> Descargar PDF Final
              </button>
            </div>
          </div>

          {/* Previsualización Visual */}
          <div className="rm-preview-container">
            <div className="paper-sheet">
              <div className="pdf-header" style={{borderBottomColor: "#3b82f6"}}>
                <h1 style={{color: "#3b82f6"}}>FUNDACIÓN UNIFRANZ</h1>
                <p>Reporte Ejecutivo de Administración de Usuarios • {new Date().toLocaleDateString()}</p>
              </div>

              {toggles.metrics && (
                <div className="pdf-section">
                  <h2>1. Resumen General</h2>
                  <div className="pdf-grid">
                    <div className="pdf-metric"><h4>Total Registrados</h4><p>{users.length}</p></div>
                    <div className="pdf-metric"><h4>Activos</h4><p style={{color: "#10b981"}}>{activeUsers.length}</p></div>
                    <div className="pdf-metric"><h4>Bajas/Inactivos</h4><p style={{color: "#ef4444"}}>{inactiveUsers.length}</p></div>
                  </div>
                </div>
              )}

              {toggles.roles && (
                <div className="pdf-section">
                  <h2>Distribución de Roles</h2>
                  <table className="pdf-table">
                    <thead><tr><th>Rol / Privilegio</th><th>Cantidad</th></tr></thead>
                    <tbody>
                      {Object.entries(roleDistribution).filter(r=>r[1]>0).map(([k,v]) => (
                        <tr key={k}><td>{k}</td><td>{v}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {toggles.activeDir && (
                <div className="pdf-section">
                  <h2>Directorio de Usuarios Activos</h2>
                  <table className="pdf-table">
                    <thead><tr><th>Usuario</th><th>Correo Electrónico</th><th>Rol</th></tr></thead>
                    <tbody>
                      {activeUsers.slice(0,5).map(u => (
                        <tr key={u.id}><td>{u.username}</td><td>{u.email}</td><td>{u.role?.name || "N/A"}</td></tr>
                      ))}
                      {activeUsers.length > 5 && <tr><td colSpan="3" style={{textAlign:"center", color:"#94a3b8"}}>... ({activeUsers.length - 5} usuarios más en el PDF)</td></tr>}
                    </tbody>
                  </table>
                </div>
              )}

              {toggles.inactiveDir && inactiveUsers.length > 0 && (
                <div className="pdf-section">
                  <h2>Registro de Bajas / Inactivos</h2>
                  <table className="pdf-table">
                    <thead><tr><th>Usuario Inactivo</th><th>Correo Electrónico</th><th>Rol</th></tr></thead>
                    <tbody>
                      {inactiveUsers.slice(0,3).map(u => (
                        <tr key={u.id}><td>{u.username}</td><td>{u.email}</td><td>{u.role?.name || "N/A"}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {(!toggles.metrics && !toggles.roles && !toggles.activeDir && !toggles.inactiveDir) && (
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
